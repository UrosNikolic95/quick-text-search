import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";

interface ItemData<T = any> {
  id: string;
  data: T;
}

interface IIndexPrams<T = any> {
  index?: string;
  items: ItemData<T>[];
}

interface IFileLocation {
  index: string;
  field: string;
  token: string;
  folder?: string;
}

interface IFileWrite extends IFileLocation {
  pointers: Map<number, number>; // document id to number of hits
}

interface IFindQuery<T = any> {
  index: string;
  data: T;
  check?: (data: T) => boolean;
  and?: boolean;
}

const dataFolder = `quick-text-search-data`;
const tokensFile = `${dataFolder}/tokens.json`;

interface ITokensData {
  counter: number;
  tokenMap: { [key: string]: number };
  documentIdToTokens: { [key: string]: number };
}

export class QuickTextFinder {
  counter = 0;
  tokenMap: { [key: string]: number } = {};
  documentIdToTokens: { [key: string]: number } = {};
  tokensToDcumentId: Map<number, string> = new Map();

  constructor() {
    const data = this.loadQuickTextFinder();
    if (data) {
      this.counter = data.counter;
      this.tokenMap = data.tokenMap;
      this.documentIdToTokens = data.documentIdToTokens;
      this.tokensToDcumentId = new Map(
        Object.entries(data.documentIdToTokens).map((el) => [el[1], el[0]])
      );
    }
  }

  saveQuickTextFinder(data: ITokensData) {
    writeFileSync(
      tokensFile,
      JSON.stringify({
        counter: data.counter,
        tokenMap: data.tokenMap,
        documentIdToTokens: data.documentIdToTokens,
      })
    );
  }

  loadQuickTextFinder(): ITokensData {
    if (existsSync(tokensFile)) {
      return JSON.parse(readFileSync(tokensFile).toString());
    }
    return null;
  }

  count(str: string[]) {
    const obj: { [key: string]: number } = {};
    for (const s of str) {
      if (!obj[s]) obj[s] = 0;
      obj[s] += 1;
    }
    return obj;
  }

  tokenize(text: string) {
    return Array.from(text.match(/[^\s]+/g));
  }

  granular(text: string) {
    const str: string[] = [];
    for (let i1 = 0; i1 < text.length; i1++) {
      for (let i2 = 0; i2 < text.length - i1; i2++) {
        str.push(text.substring(i2, i2 + i1 + 1));
      }
    }
    return str;
  }

  tokenizeGranual(text: string) {
    return this.tokenize(text).flatMap((token) => this.granular(token));
  }

  getFileName({ index, field, token, folder = "index" }: IFileLocation) {
    const dir = `${dataFolder}/${index}/${folder}/${field}`;
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    return `${dir}/${token}.json`;
  }

  loadIndexFile(name: string) {
    return new Map(
      JSON.parse(readFileSync(name).toString()) as [number, number][]
    );
  }

  generateDocumentName(index: string, documentToken: number) {
    const documentId = this.tokensToDcumentId.get(documentToken);
    const dir = `${dataFolder}/${index}/documents`;
    if (!existsSync(dir)) {
      mkdirSync(dir, { recursive: true });
    }
    return `${dir}/${documentId}.json`;
  }

  saveDocument(index: string, data: ItemData) {
    writeFileSync(
      this.generateDocumentName(index, this.getDocumentIdToken(data.id)),
      JSON.stringify(data)
    );
  }

  readDocumentById(index: string, id: string): ItemData {
    try {
      return JSON.parse(
        readFileSync(
          this.generateDocumentName(index, this.getDocumentIdToken(id))
        ).toString()
      );
    } catch (err) {
      return null;
    }
  }

  readDocumentByToken(index: string, token: number): ItemData {
    try {
      return JSON.parse(
        readFileSync(this.generateDocumentName(index, token)).toString()
      );
    } catch (err) {
      return null;
    }
  }

  readAndCheckDocument(queryParams: IFindQuery, entry: [number, number]) {
    const data = this.readDocumentByToken(queryParams.index, entry[0]);
    if (!data) return null;
    if (!queryParams.check)
      return {
        data,
        hits: entry[1],
      };
    if (queryParams.check(data))
      return {
        data,
        hits: entry[1],
      };
    return null;
  }

  saveIndexData(fileName: string, data: Map<number, number>) {
    writeFileSync(fileName, JSON.stringify(Array.from(data.entries())));
  }

  unionMap(map: Map<number, number>, add: Map<number, number>) {
    for (const entry of add.entries()) {
      map.set(entry[0], map.get(entry[0]) + entry[1]);
    }
  }

  subtractMap(map: Map<number, number>, subtract: Map<number, number>) {
    for (const entry of map.entries()) {
      if (subtract.has(entry[0])) map.delete(entry[0]);
    }
  }

  intersectionMap(
    map: Map<number, number>,
    intersectWith: Map<number, number>
  ) {
    for (const entry of map.entries()) {
      if (intersectWith.has(entry[0])) {
        map.set(entry[0], map.get(entry[0]) + entry[1]);
      } else {
        map.delete(entry[0]);
      }
    }
  }

  subtractIndexData(data: IFileWrite) {
    const fileName = this.getFileName(data);
    if (existsSync(fileName)) {
      const oldData = this.loadIndexFile(fileName);
      this.subtractMap(oldData, data.pointers);
      this.saveIndexData(fileName, oldData);
    } else {
      this.saveIndexData(fileName, data.pointers);
    }
  }

  addIndexData(data: IFileWrite) {
    const fileName = this.getFileName(data);
    if (existsSync(fileName)) {
      const oldData = this.loadIndexFile(fileName);
      this.unionMap(oldData, data.pointers);
      this.saveIndexData(fileName, oldData);
    } else {
      this.saveIndexData(fileName, data.pointers);
    }
  }

  getDocumentIdToken(docId: string) {
    if (!this.documentIdToTokens[docId]) {
      const token = this.counter++;
      this.documentIdToTokens[docId] = token;
      this.tokensToDcumentId.set(token, docId);
    }
    return this.documentIdToTokens[docId];
  }

  getWordToken(token: string) {
    if (!this.tokenMap[token]) this.tokenMap[token] = this.counter++;
    return this.tokenMap[token];
  }

  readAllDocuments<T>({ index = "default", items }: IIndexPrams<T>) {
    const data: ItemData<T>[] = [];
    for (const item of items) {
      const doc = this.readDocumentById(index, item.id);
      if (doc) data.push(doc);
    }
    return data;
  }

  saveAllDocuments<T>({ index = "default", items }: IIndexPrams<T>) {
    for (const item of items) {
      this.saveDocument(index, item);
    }
  }

  getCreateIndexData<T>({ index = "default", items }: IIndexPrams<T>) {
    const fileData: {
      [key: string]: IFileWrite;
    } = {};
    for (const item of items) {
      const docIdToken = this.getDocumentIdToken(item.id);
      for (const field of Object.keys(item.data)) {
        const tokens = this.tokenizeGranual(item.data[field]);
        const counted = this.count(tokens);
        for (const token of Object.keys(counted)) {
          const tokenNumber = this.getWordToken(token);
          const key = [index, field, tokenNumber].join();
          if (!fileData[key])
            fileData[key] = {
              index,
              field,
              token: tokenNumber.toString(),
              pointers: new Map(),
            };
          const d = fileData[key];
          d.pointers.set(docIdToken, counted[token]);
        }
      }
    }
    return Object.values(fileData);
  }

  index(indexParams: IIndexPrams) {
    const oldData = this.readAllDocuments(indexParams);
    const subtractData = this.getCreateIndexData({
      index: indexParams.index,
      items: oldData,
    });
    for (const data of subtractData) {
      this.subtractIndexData(data);
    }
    this.saveAllDocuments(indexParams);
    const writeData = this.getCreateIndexData(indexParams);
    this.saveQuickTextFinder(this);
    for (const data of writeData) {
      this.addIndexData(data);
    }
  }

  find(queryParams: IFindQuery) {
    const found = new Map<number, number>();
    for (const field of Object.keys(queryParams.data)) {
      const tokens = this.tokenize(queryParams.data[field]);
      const counted = this.count(tokens);
      const uniqTokens = Object.keys(counted);
      if (queryParams.and) {
        const token = uniqTokens.pop();
        const tokenNumber = this.getWordToken(token);
        const fileName = this.getFileName({
          index: queryParams.index,
          token: tokenNumber.toString(),
          field: field,
        });
        const pointers = this.loadIndexFile(fileName);
        this.unionMap(found, pointers);
      }
      for (const token of uniqTokens) {
        const tokenNumber = this.getWordToken(token);
        const fileName = this.getFileName({
          index: queryParams.index,
          token: tokenNumber.toString(),
          field: field,
        });
        const pointers = this.loadIndexFile(fileName);
        if (queryParams.and) {
          this.intersectionMap(found, pointers);
        } else {
          this.unionMap(found, pointers);
        }
      }
    }
    return Array.from(found.entries())
      .map((entry) => this.readAndCheckDocument(queryParams, entry))
      .filter((el) => el); // remove null values
  }
}
