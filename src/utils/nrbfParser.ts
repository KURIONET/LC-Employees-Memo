/**
 * MS-NRBF (.NET Remoting Binary Format / BinaryFormatter) の安全な読み取り専用パーサー。
 * 任意のコード実行を行わず、バイナリストリームを純粋な JS 値・オブジェクトグラフとして展開する。
 *
 * 主な対応レコード:
 * 0: SerializedStreamHeader, 1: ClassWithId, 4: SystemClassWithMembersAndTypes,
 * 5: ClassWithMembersAndTypes, 6: BinaryObjectString, 7: BinaryArray,
 * 8: MemberPrimitiveTyped, 9: MemberReference, 10: ObjectNull, 11: MessageEnd,
 * 12: BinaryLibrary, 13: ObjectNullMultiple256, 14: ObjectNullMultiple,
 * 15: ArraySinglePrimitive, 16: ArraySingleObject, 17: ArraySingleString
 */

type PrimitiveTypeEnum = number;

interface MemberTypeInfo {
  binaryTypes: number[];
  additionalInfos: unknown[];
}

interface ClassMetadata {
  name: string;
  memberNames: string[];
  typeInfo: MemberTypeInfo;
}

interface RefPlaceholder {
  __nrbfRef: number;
}

interface NrbfClassObject {
  __nrbfType: string;
  [key: string]: unknown;
}

const BinaryType = {
  Primitive: 0,
  String: 1,
  Object: 2,
  SystemClass: 3,
  Class: 4,
  ObjectArray: 5,
  StringArray: 6,
  PrimitiveArray: 7,
} as const;

const PrimitiveType = {
  Boolean: 1,
  Byte: 2,
  Char: 3,
  Decimal: 5,
  Double: 6,
  Int16: 7,
  Int32: 8,
  Int64: 9,
  SByte: 10,
  Single: 11,
  TimeSpan: 12,
  DateTime: 13,
  UInt16: 14,
  UInt32: 15,
  UInt64: 16,
  Null: 17,
  String: 18,
} as const;

class BinaryReader {
  private bytes: Uint8Array;
  private view: DataView;
  private offset = 0;
  private utf8 = new TextDecoder('utf-8');

  constructor(buffer: ArrayBuffer | Uint8Array) {
    this.bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
    this.view = new DataView(this.bytes.buffer, this.bytes.byteOffset, this.bytes.byteLength);
  }

  get eof(): boolean {
    return this.offset >= this.bytes.length;
  }

  get pos(): number {
    return this.offset;
  }

  readByte(): number {
    if (this.offset >= this.bytes.length) throw new Error('NRBF: 予期しないファイル終端です');
    return this.bytes[this.offset++];
  }

  readSByte(): number {
    const v = this.view.getInt8(this.offset);
    this.offset += 1;
    return v;
  }

  readBoolean(): boolean {
    return this.readByte() !== 0;
  }

  readInt16(): number {
    const v = this.view.getInt16(this.offset, true);
    this.offset += 2;
    return v;
  }

  readUInt16(): number {
    const v = this.view.getUint16(this.offset, true);
    this.offset += 2;
    return v;
  }

  readInt32(): number {
    const v = this.view.getInt32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readUInt32(): number {
    const v = this.view.getUint32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readInt64(): number {
    const v = this.view.getBigInt64(this.offset, true);
    this.offset += 8;
    return Number(v);
  }

  readUInt64(): number {
    const v = this.view.getBigUint64(this.offset, true);
    this.offset += 8;
    return Number(v);
  }

  readSingle(): number {
    const v = this.view.getFloat32(this.offset, true);
    this.offset += 4;
    return v;
  }

  readDouble(): number {
    const v = this.view.getFloat64(this.offset, true);
    this.offset += 8;
    return v;
  }

  read7BitEncodedInt(): number {
    let result = 0;
    let shift = 0;
    for (let i = 0; i < 5; i++) {
      const b = this.readByte();
      result |= (b & 0x7f) << shift;
      if ((b & 0x80) === 0) return result;
      shift += 7;
    }
    throw new Error('NRBF: 不正な7-bitエンコード長です');
  }

  readLengthPrefixedString(): string {
    const len = this.read7BitEncodedInt();
    if (len < 0 || this.offset + len > this.bytes.length) {
      throw new Error('NRBF: 文字列長がファイルサイズを超えています');
    }
    const slice = this.bytes.subarray(this.offset, this.offset + len);
    this.offset += len;
    return this.utf8.decode(slice);
  }

  readChar(): string {
    // UTF-8 1文字分を読み取る
    const first = this.readByte();
    let extra = 0;
    if ((first & 0x80) === 0) extra = 0;
    else if ((first & 0xe0) === 0xc0) extra = 1;
    else if ((first & 0xf0) === 0xe0) extra = 2;
    else if ((first & 0xf8) === 0xf0) extra = 3;
    const buf = new Uint8Array(1 + extra);
    buf[0] = first;
    for (let i = 0; i < extra; i++) buf[i + 1] = this.readByte();
    return this.utf8.decode(buf);
  }
}

export interface NrbfParseResult {
  rootId: number;
  root: unknown;
  objectCount: number;
  libraries: string[];
}

export function isNrbfBinary(buffer: ArrayBuffer | Uint8Array): boolean {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  if (bytes.length < 17) return false;
  // RecordTypeEnum.SerializedStreamHeader === 0, MajorVersion === 1, MinorVersion === 0
  if (bytes[0] !== 0) return false;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const major = view.getInt32(9, true);
  const minor = view.getInt32(13, true);
  return major === 1 && minor === 0;
}

export function parseNrbf(buffer: ArrayBuffer | Uint8Array): NrbfParseResult {
  const reader = new BinaryReader(buffer);
  const objects = new Map<number, unknown>();
  const classMetas = new Map<number, ClassMetadata>();
  const libraries: string[] = [];
  let rootId = 0;

  function readPrimitive(type: PrimitiveTypeEnum): unknown {
    switch (type) {
      case PrimitiveType.Boolean:
        return reader.readBoolean();
      case PrimitiveType.Byte:
        return reader.readByte();
      case PrimitiveType.Char:
        return reader.readChar();
      case PrimitiveType.Decimal:
      case PrimitiveType.String:
        return reader.readLengthPrefixedString();
      case PrimitiveType.Double:
        return reader.readDouble();
      case PrimitiveType.Int16:
        return reader.readInt16();
      case PrimitiveType.Int32:
        return reader.readInt32();
      case PrimitiveType.Int64:
      case PrimitiveType.TimeSpan:
      case PrimitiveType.DateTime:
        return reader.readInt64();
      case PrimitiveType.SByte:
        return reader.readSByte();
      case PrimitiveType.Single:
        return reader.readSingle();
      case PrimitiveType.UInt16:
        return reader.readUInt16();
      case PrimitiveType.UInt32:
        return reader.readUInt32();
      case PrimitiveType.UInt64:
        return reader.readUInt64();
      case PrimitiveType.Null:
        return null;
      default:
        throw new Error(`NRBF: 未対応のプリミティブ型 (${type})`);
    }
  }

  function readMemberTypeInfo(memberCount: number): MemberTypeInfo {
    const binaryTypes: number[] = [];
    for (let i = 0; i < memberCount; i++) {
      binaryTypes.push(reader.readByte());
    }
    const additionalInfos: unknown[] = [];
    for (let i = 0; i < memberCount; i++) {
      const bt = binaryTypes[i];
      if (bt === BinaryType.Primitive || bt === BinaryType.PrimitiveArray) {
        additionalInfos.push(reader.readByte());
      } else if (bt === BinaryType.SystemClass) {
        additionalInfos.push(reader.readLengthPrefixedString());
      } else if (bt === BinaryType.Class) {
        const className = reader.readLengthPrefixedString();
        const libId = reader.readInt32();
        additionalInfos.push({ className, libId });
      } else {
        additionalInfos.push(null);
      }
    }
    return { binaryTypes, additionalInfos };
  }

  function readClassValues(meta: ClassMetadata): NrbfClassObject {
    const obj: NrbfClassObject = { __nrbfType: meta.name };
    for (let i = 0; i < meta.memberNames.length; i++) {
      const fieldName = meta.memberNames[i];
      const bt = meta.typeInfo.binaryTypes[i];
      if (bt === BinaryType.Primitive) {
        obj[fieldName] = readPrimitive(meta.typeInfo.additionalInfos[i] as number);
      } else {
        obj[fieldName] = readNextRecordAsValue();
      }
    }
    return obj;
  }

  function readArrayItems(length: number): unknown[] {
    const arr: unknown[] = [];
    while (arr.length < length) {
      const recType = reader.readByte();
      if (recType === 10) {
        arr.push(null);
      } else if (recType === 13) {
        const count = reader.readByte();
        for (let k = 0; k < count && arr.length < length; k++) arr.push(null);
      } else if (recType === 14) {
        const count = reader.readInt32();
        for (let k = 0; k < count && arr.length < length; k++) arr.push(null);
      } else {
        arr.push(readRecordByType(recType));
      }
    }
    return arr;
  }

  function readNextRecordAsValue(): unknown {
    const recType = reader.readByte();
    return readRecordByType(recType);
  }

  function readRecordByType(recType: number): unknown {
    switch (recType) {
      case 0: {
        // SerializedStreamHeader
        rootId = reader.readInt32();
        reader.readInt32(); // headerId
        reader.readInt32(); // majorVersion
        reader.readInt32(); // minorVersion
        return undefined;
      }
      case 1: {
        // ClassWithId
        const objectId = reader.readInt32();
        const metadataId = reader.readInt32();
        const meta = classMetas.get(metadataId);
        if (!meta) throw new Error(`NRBF: ClassWithId の参照メタデータ(${metadataId})が見つかりません`);
        const obj = readClassValues(meta);
        objects.set(objectId, obj);
        return obj;
      }
      case 2:
      case 3: {
        // SystemClassWithMembers / ClassWithMembers (稀)
        const objectId = reader.readInt32();
        const name = reader.readLengthPrefixedString();
        const memberCount = reader.readInt32();
        const memberNames: string[] = [];
        for (let i = 0; i < memberCount; i++) memberNames.push(reader.readLengthPrefixedString());
        if (recType === 3) reader.readInt32(); // libraryId
        const obj: NrbfClassObject = { __nrbfType: name };
        for (const mn of memberNames) {
          obj[mn] = readNextRecordAsValue();
        }
        objects.set(objectId, obj);
        return obj;
      }
      case 4:
      case 5: {
        // SystemClassWithMembersAndTypes / ClassWithMembersAndTypes
        const objectId = reader.readInt32();
        const name = reader.readLengthPrefixedString();
        const memberCount = reader.readInt32();
        const memberNames: string[] = [];
        for (let i = 0; i < memberCount; i++) memberNames.push(reader.readLengthPrefixedString());
        const typeInfo = readMemberTypeInfo(memberCount);
        if (recType === 5) reader.readInt32(); // libraryId
        const meta: ClassMetadata = { name, memberNames, typeInfo };
        classMetas.set(objectId, meta);
        const obj = readClassValues(meta);
        objects.set(objectId, obj);
        return obj;
      }
      case 6: {
        // BinaryObjectString
        const objectId = reader.readInt32();
        const str = reader.readLengthPrefixedString();
        objects.set(objectId, str);
        return str;
      }
      case 7: {
        // BinaryArray
        const objectId = reader.readInt32();
        const arrayType = reader.readByte();
        const rank = reader.readInt32();
        const lengths: number[] = [];
        for (let i = 0; i < rank; i++) lengths.push(reader.readInt32());
        if (arrayType === 3 || arrayType === 4 || arrayType === 5) {
          for (let i = 0; i < rank; i++) reader.readInt32(); // lowerBounds
        }
        const elemBinaryType = reader.readByte();
        let elemAdditional: unknown = null;
        if (elemBinaryType === BinaryType.Primitive || elemBinaryType === BinaryType.PrimitiveArray) {
          elemAdditional = reader.readByte();
        } else if (elemBinaryType === BinaryType.SystemClass) {
          elemAdditional = reader.readLengthPrefixedString();
        } else if (elemBinaryType === BinaryType.Class) {
          reader.readLengthPrefixedString();
          reader.readInt32();
        }
        const total = lengths.reduce((a, b) => a * b, 1);
        let arr: unknown[];
        if (elemBinaryType === BinaryType.Primitive) {
          arr = [];
          for (let i = 0; i < total; i++) arr.push(readPrimitive(elemAdditional as number));
        } else {
          arr = readArrayItems(total);
        }
        objects.set(objectId, arr);
        return arr;
      }
      case 8: {
        // MemberPrimitiveTyped
        const primType = reader.readByte();
        return readPrimitive(primType);
      }
      case 9: {
        // MemberReference
        const idRef = reader.readInt32();
        return { __nrbfRef: idRef } satisfies RefPlaceholder;
      }
      case 10:
        return null;
      case 11:
        // MessageEnd
        return Symbol.for('NRBF_END');
      case 12: {
        // BinaryLibrary
        reader.readInt32(); // libraryId
        const libName = reader.readLengthPrefixedString();
        libraries.push(libName);
        return undefined;
      }
      case 15: {
        // ArraySinglePrimitive
        const objectId = reader.readInt32();
        const length = reader.readInt32();
        const primType = reader.readByte();
        const arr: unknown[] = [];
        for (let i = 0; i < length; i++) arr.push(readPrimitive(primType));
        objects.set(objectId, arr);
        return arr;
      }
      case 16:
      case 17: {
        // ArraySingleObject / ArraySingleString
        const objectId = reader.readInt32();
        const length = reader.readInt32();
        const arr = readArrayItems(length);
        objects.set(objectId, arr);
        return arr;
      }
      default:
        throw new Error(`NRBF: 未対応のレコード種別 (${recType} at offset ${reader.pos})`);
    }
  }

  while (!reader.eof) {
    const recType = reader.readByte();
    const res = readRecordByType(recType);
    if (res === Symbol.for('NRBF_END')) break;
  }

  // 参照解決＆.NET Dictionary / List のJSオブジェクト・配列への正規化
  const visited = new WeakMap<object, unknown>();

  function resolveValue(val: unknown, depth = 0): unknown {
    if (depth > 48 || val === null || val === undefined || typeof val !== 'object') {
      return val;
    }

    if ('__nrbfRef' in val) {
      const target = objects.get((val as RefPlaceholder).__nrbfRef);
      return resolveValue(target, depth + 1);
    }

    if (visited.has(val)) {
      return visited.get(val);
    }

    if (Array.isArray(val)) {
      const out: unknown[] = [];
      visited.set(val, out);
      for (const item of val) {
        out.push(resolveValue(item, depth + 1));
      }
      return out;
    }

    const rec = val as NrbfClassObject;
    const typeName = typeof rec.__nrbfType === 'string' ? rec.__nrbfType : '';

    // System.Collections.Generic.Dictionary`2 の展開
    if (typeName.includes('Dictionary`2') && 'KeyValuePairs' in rec) {
      const dictOut: Record<string, unknown> = {};
      visited.set(val, dictOut);
      const pairs = resolveValue(rec.KeyValuePairs, depth + 1);
      if (Array.isArray(pairs)) {
        for (const p of pairs) {
          if (p && typeof p === 'object') {
            const pairObj = p as Record<string, unknown>;
            const k = pairObj.key ?? pairObj.Key;
            const v = pairObj.value ?? pairObj.Value;
            if (k !== undefined && k !== null) {
              dictOut[String(k)] = v;
            }
          }
        }
      }
      return dictOut;
    }

    // System.Collections.Generic.List`1 の展開
    if (typeName.includes('List`1') && '_items' in rec) {
      const listOut: unknown[] = [];
      visited.set(val, listOut);
      const items = resolveValue(rec._items, depth + 1);
      const size = typeof rec._size === 'number' ? rec._size : Array.isArray(items) ? items.length : 0;
      if (Array.isArray(items)) {
        for (let i = 0; i < Math.min(size, items.length); i++) {
          listOut.push(items[i]);
        }
      }
      return listOut;
    }

    const plain: Record<string, unknown> = {};
    visited.set(val, plain);
    for (const [k, v] of Object.entries(rec)) {
      if (k === '__nrbfType') continue;
      plain[k] = resolveValue(v, depth + 1);
    }
    return plain;
  }

  const rawRoot = objects.get(rootId) ?? [...objects.values()][0] ?? null;
  const resolvedRoot = resolveValue(rawRoot);

  return {
    rootId,
    root: resolvedRoot,
    objectCount: objects.size,
    libraries,
  };
}
