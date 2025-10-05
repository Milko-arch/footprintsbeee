export enum WordStatus {
  Pending = 'pending',
  Processing = 'processing',
  Done = 'done',
  Error = 'error',
}

export interface Word {
  id: number;
  text: string;
  status: WordStatus;
  audioBlob: Blob | null;
  phonetic: string | null;
}

export interface Student {
  name: string;
  grade: string | null;
}
