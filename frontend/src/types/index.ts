export interface User {
  id: string;
  email: string;
  storage_used: number;
  storage_quota: number;
  storage_used_percent: number;
}

export interface AuthResponse {
  access_token: string;
  token_type: string;
  user: User;
}

export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterCredentials {
  email: string;
  password: string;
}

export interface FileItem {
  id: string;
  name: string;
  size_bytes: number;
  mime_type: string;
  created_at: string;
  updated_at: string;
  // Encryption fields
  is_encrypted: boolean;
  encryption_iv?: string;
  encryption_salt?: string;
  encrypted_name?: string;
  encrypted_name_iv?: string;
  original_mime_type?: string;
}

export interface EncryptedUploadParams {
  encryptedBlob: Blob;
  encryptionIv: string;
  encryptionSalt: string;
  encryptedName: string;
  encryptedNameIv: string;
  originalName: string;
  originalMimeType: string;
}

export interface ApiError {
  detail: string;
}
