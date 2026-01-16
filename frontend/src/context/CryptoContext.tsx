import { createContext, useContext, useState, useCallback } from 'react';
import type { ReactNode } from 'react';
import {
  deriveKeyFromPassword,
  encryptFile,
  decryptFile,
  encryptString,
  decryptString,
  base64ToArrayBuffer,
  arrayBufferToBase64,
} from '../services/crypto';

interface EncryptedFileResult {
  encryptedBlob: Blob;
  iv: string;
  salt: string;
  encryptedName: string;
  encryptedNameIv: string;
}

interface CryptoContextType {
  isUnlocked: boolean;
  unlock: (password: string, saltBase64: string) => Promise<boolean>;
  lock: () => void;
  encryptFileData: (file: File) => Promise<EncryptedFileResult>;
  decryptFileData: (
    encryptedData: ArrayBuffer,
    ivBase64: string
  ) => Promise<ArrayBuffer>;
  decryptFileName: (encryptedName: string, ivBase64: string) => Promise<string>;
}

const CryptoContext = createContext<CryptoContextType | undefined>(undefined);

export function CryptoProvider({ children }: { children: ReactNode }) {
  // Master key stored only in memory - never persisted
  const [masterKey, setMasterKey] = useState<CryptoKey | null>(null);

  const isUnlocked = masterKey !== null;

  const unlock = useCallback(async (password: string, saltBase64: string): Promise<boolean> => {
    try {
      const salt = base64ToArrayBuffer(saltBase64);
      const key = await deriveKeyFromPassword(password, salt);
      setMasterKey(key);
      return true;
    } catch (error) {
      console.error('Failed to derive key:', error);
      return false;
    }
  }, []);

  const lock = useCallback(() => {
    setMasterKey(null);
  }, []);

  const encryptFileData = useCallback(async (file: File): Promise<EncryptedFileResult> => {
    if (!masterKey) {
      throw new Error('Encryption not unlocked');
    }

    // Read file as ArrayBuffer
    const fileBuffer = await file.arrayBuffer();

    // Encrypt file content
    const { encrypted, iv, salt } = await encryptFile(fileBuffer, masterKey);

    // Encrypt filename
    const { encrypted: encryptedName, iv: encryptedNameIv } = await encryptString(
      file.name,
      masterKey
    );

    // Create blob from encrypted data
    const encryptedBlob = new Blob([encrypted], { type: 'application/octet-stream' });

    return {
      encryptedBlob,
      iv: arrayBufferToBase64(iv),
      salt: arrayBufferToBase64(salt),
      encryptedName,
      encryptedNameIv,
    };
  }, [masterKey]);

  const decryptFileData = useCallback(async (
    encryptedData: ArrayBuffer,
    ivBase64: string
  ): Promise<ArrayBuffer> => {
    if (!masterKey) {
      throw new Error('Encryption not unlocked');
    }

    const iv = base64ToArrayBuffer(ivBase64);
    return decryptFile(encryptedData, masterKey, iv);
  }, [masterKey]);

  const decryptFileName = useCallback(async (
    encryptedName: string,
    ivBase64: string
  ): Promise<string> => {
    if (!masterKey) {
      throw new Error('Encryption not unlocked');
    }

    return decryptString(encryptedName, masterKey, ivBase64);
  }, [masterKey]);

  return (
    <CryptoContext.Provider
      value={{
        isUnlocked,
        unlock,
        lock,
        encryptFileData,
        decryptFileData,
        decryptFileName,
      }}
    >
      {children}
    </CryptoContext.Provider>
  );
}

export function useCrypto() {
  const context = useContext(CryptoContext);
  if (context === undefined) {
    throw new Error('useCrypto must be used within a CryptoProvider');
  }
  return context;
}
