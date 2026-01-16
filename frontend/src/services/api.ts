import axios from 'axios';
import type { AxiosError, InternalAxiosRequestConfig } from 'axios';
import type { AuthResponse, LoginCredentials, RegisterCredentials, User, FileItem, ApiError, EncryptedUploadParams } from '../types';

const API_BASE_URL = 'http://localhost:8000';

const api = axios.create({
  baseURL: API_BASE_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

api.interceptors.request.use((config: InternalAxiosRequestConfig) => {
  const token = localStorage.getItem('access_token');
  if (token && config.headers) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: AxiosError<ApiError>) => {
    if (error.response?.status === 401) {
      localStorage.removeItem('access_token');
      window.location.href = '/login';
    }
    return Promise.reject(error);
  }
);

export const authApi = {
  register: async (credentials: RegisterCredentials): Promise<AuthResponse> => {
    const response = await api.post<AuthResponse>('/auth/register', credentials);
    return response.data;
  },

  login: async (credentials: LoginCredentials): Promise<AuthResponse> => {
    const response = await api.post<AuthResponse>('/auth/login', credentials);
    return response.data;
  },

  me: async (): Promise<User> => {
    const response = await api.get<User>('/auth/me');
    return response.data;
  },

  getEncryptionSalt: async (): Promise<string> => {
    const response = await api.post<{ salt: string }>('/auth/encryption-salt');
    return response.data.salt;
  },
};

export const filesApi = {
  list: async (): Promise<FileItem[]> => {
    const response = await api.get<FileItem[]>('/files');
    return response.data;
  },

  upload: async (file: File, onProgress?: (progress: number) => void): Promise<FileItem> => {
    const formData = new FormData();
    formData.append('file', file);

    const response = await api.post<FileItem>('/files/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const progress = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(progress);
        }
      },
    });
    return response.data;
  },

  uploadEncrypted: async (
    params: EncryptedUploadParams,
    onProgress?: (progress: number) => void
  ): Promise<FileItem> => {
    const formData = new FormData();
    formData.append('file', params.encryptedBlob, 'encrypted.bin');
    formData.append('encryption_iv', params.encryptionIv);
    formData.append('encryption_salt', params.encryptionSalt);
    formData.append('encrypted_name', params.encryptedName);
    formData.append('encrypted_name_iv', params.encryptedNameIv);
    formData.append('original_name', params.originalName);
    formData.append('original_mime_type', params.originalMimeType);

    const response = await api.post<FileItem>('/files/upload', formData, {
      headers: {
        'Content-Type': 'multipart/form-data',
      },
      onUploadProgress: (progressEvent) => {
        if (onProgress && progressEvent.total) {
          const progress = Math.round((progressEvent.loaded * 100) / progressEvent.total);
          onProgress(progress);
        }
      },
    });
    return response.data;
  },

  download: async (fileId: string): Promise<Blob> => {
    const response = await api.get(`/files/${fileId}/download`, {
      responseType: 'blob',
    });
    return response.data;
  },

  downloadAll: async (): Promise<Blob> => {
    const response = await api.get('/files/download-all', {
      responseType: 'blob',
    });
    return response.data;
  },

  delete: async (fileId: string): Promise<void> => {
    await api.delete(`/files/${fileId}`);
  },
};

export default api;
