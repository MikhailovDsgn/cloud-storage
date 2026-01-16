import api from './api';
import type {
  InitiateUploadParams,
  InitiateUploadResponse,
  ChunkUploadResponse,
  UploadStatusResponse,
  FileItem,
  ChunkedUploadProgress,
} from '../types';

const CONCURRENT_UPLOADS = 3; // Max parallel chunk uploads

export class ChunkedUploader {
  private uploadId: string | null = null;
  private chunkSize: number = 5 * 1024 * 1024; // 5 MB default
  private totalChunks: number = 0;
  private uploadedParts: Set<number> = new Set();
  private abortController: AbortController | null = null;
  private isAborted: boolean = false;

  constructor(
    private file: File | Blob,
    private params: InitiateUploadParams,
    private onProgress?: (progress: ChunkedUploadProgress) => void
  ) {}

  async upload(): Promise<FileItem> {
    this.abortController = new AbortController();
    this.isAborted = false;

    // 1. Initiate upload
    const initResponse = await this.initiateUpload();
    this.uploadId = initResponse.upload_id;
    this.chunkSize = initResponse.chunk_size;
    this.totalChunks = initResponse.total_chunks;

    // 2. Upload chunks
    await this.uploadChunks();

    // 3. Complete upload
    return await this.completeUpload();
  }

  async resume(uploadId: string): Promise<FileItem> {
    this.abortController = new AbortController();
    this.isAborted = false;
    this.uploadId = uploadId;

    // Get status
    const status = await this.getStatus(uploadId);
    this.totalChunks = status.total_chunks;
    this.uploadedParts = new Set(status.uploaded_parts);

    // Report current progress
    this.reportProgress();

    // Upload remaining chunks
    await this.uploadChunks();

    // Complete
    return await this.completeUpload();
  }

  abort(): void {
    this.isAborted = true;
    this.abortController?.abort();
    if (this.uploadId) {
      api.delete(`/files/multipart/${this.uploadId}`).catch(() => {});
    }
  }

  private async initiateUpload(): Promise<InitiateUploadResponse> {
    const response = await api.post<InitiateUploadResponse>(
      '/files/multipart/initiate',
      {
        filename: this.params.filename,
        total_size: this.params.totalSize,
        content_type: this.params.contentType,
        is_encrypted: this.params.isEncrypted,
        encryption_iv: this.params.encryptionIv,
        encryption_salt: this.params.encryptionSalt,
        encrypted_name: this.params.encryptedName,
        encrypted_name_iv: this.params.encryptedNameIv,
        original_name: this.params.originalName,
        original_mime_type: this.params.originalMimeType,
      }
    );
    return response.data;
  }

  private async uploadChunks(): Promise<void> {
    // Get list of chunks that need to be uploaded
    const chunksToUpload: number[] = [];
    for (let i = 1; i <= this.totalChunks; i++) {
      if (!this.uploadedParts.has(i)) {
        chunksToUpload.push(i);
      }
    }

    // Upload in batches for controlled parallelism
    for (let i = 0; i < chunksToUpload.length; i += CONCURRENT_UPLOADS) {
      if (this.isAborted) {
        throw new Error('Upload aborted');
      }

      const batch = chunksToUpload.slice(i, i + CONCURRENT_UPLOADS);
      await Promise.all(batch.map((partNumber) => this.uploadChunk(partNumber)));
    }
  }

  private async uploadChunk(partNumber: number): Promise<void> {
    if (this.isAborted) {
      throw new Error('Upload aborted');
    }

    const start = (partNumber - 1) * this.chunkSize;
    const end = Math.min(start + this.chunkSize, this.file.size);
    const chunk = this.file.slice(start, end);

    const formData = new FormData();
    formData.append('file', chunk);

    const response = await api.post<ChunkUploadResponse>(
      `/files/multipart/${this.uploadId}/chunk/${partNumber}`,
      formData,
      {
        headers: { 'Content-Type': 'multipart/form-data' },
        signal: this.abortController?.signal,
      }
    );

    this.uploadedParts.add(partNumber);
    this.reportProgress();

    return;
  }

  private async completeUpload(): Promise<FileItem> {
    const response = await api.post<{ file: FileItem }>(
      `/files/multipart/${this.uploadId}/complete`
    );
    return response.data.file;
  }

  private async getStatus(uploadId: string): Promise<UploadStatusResponse> {
    const response = await api.get<UploadStatusResponse>(
      `/files/multipart/${uploadId}/status`
    );
    return response.data;
  }

  private reportProgress(): void {
    if (!this.onProgress) return;

    const uploadedBytes = Math.min(
      this.uploadedParts.size * this.chunkSize,
      this.file.size
    );
    const percent = Math.round((this.uploadedParts.size / this.totalChunks) * 100);

    this.onProgress({
      phase: 'uploading',
      uploadedChunks: this.uploadedParts.size,
      totalChunks: this.totalChunks,
      uploadedBytes,
      totalBytes: this.file.size,
      percent,
    });
  }
}

/**
 * Upload a large encrypted file using chunked upload
 */
export async function uploadLargeEncryptedFile(
  file: File,
  encryptFileData: (file: File) => Promise<{
    encryptedBlob: Blob;
    iv: string;
    salt: string;
    encryptedName: string;
    encryptedNameIv: string;
  }>,
  onProgress?: (progress: ChunkedUploadProgress) => void
): Promise<FileItem> {
  // Phase 1: Encrypt the file
  onProgress?.({
    phase: 'encrypting',
    encryptionProgress: 0,
    uploadedChunks: 0,
    totalChunks: 0,
    uploadedBytes: 0,
    totalBytes: file.size,
    percent: 0,
  });

  const encrypted = await encryptFileData(file);

  onProgress?.({
    phase: 'encrypting',
    encryptionProgress: 100,
    uploadedChunks: 0,
    totalChunks: 0,
    uploadedBytes: 0,
    totalBytes: encrypted.encryptedBlob.size,
    percent: 0,
  });

  // Phase 2: Chunked upload
  const uploader = new ChunkedUploader(
    encrypted.encryptedBlob,
    {
      filename: 'encrypted.bin',
      totalSize: encrypted.encryptedBlob.size,
      contentType: 'application/octet-stream',
      isEncrypted: true,
      encryptionIv: encrypted.iv,
      encryptionSalt: encrypted.salt,
      encryptedName: encrypted.encryptedName,
      encryptedNameIv: encrypted.encryptedNameIv,
      originalName: file.name,
      originalMimeType: file.type || 'application/octet-stream',
    },
    onProgress
  );

  return uploader.upload();
}

/**
 * Upload a large unencrypted file using chunked upload
 */
export async function uploadLargeFile(
  file: File,
  onProgress?: (progress: ChunkedUploadProgress) => void
): Promise<FileItem> {
  const uploader = new ChunkedUploader(
    file,
    {
      filename: file.name,
      totalSize: file.size,
      contentType: file.type || 'application/octet-stream',
      isEncrypted: false,
    },
    onProgress
  );

  return uploader.upload();
}
