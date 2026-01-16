import { useState, useRef } from 'react';
import type { DragEvent, ChangeEvent } from 'react';
import { filesApi } from '../../services/api';
import { useCrypto } from '../../context/CryptoContext';
import { uploadLargeFile, uploadLargeEncryptedFile } from '../../services/chunkedUpload';
import type { AxiosError } from 'axios';
import type { ApiError, ChunkedUploadProgress } from '../../types';

const MAX_FILE_SIZE = 1024 * 1024 * 1024; // 1 GB
const CHUNK_THRESHOLD = 4 * 1024 * 1024; // Use chunked upload above 4 MB

interface FileUploadProps {
  onUploadComplete: () => void;
}

interface UploadingFile {
  file: File;
  progress: number;
  chunksInfo?: string;
  error?: string;
  status: 'pending' | 'encrypting' | 'uploading' | 'done' | 'error';
}

export default function FileUpload({ onUploadComplete }: FileUploadProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [uploadingFiles, setUploadingFiles] = useState<UploadingFile[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const { isUnlocked, encryptFileData } = useCrypto();

  const formatBytes = (bytes: number): string => {
    if (bytes === 0) return '0 Б';
    const k = 1024;
    const sizes = ['Б', 'КБ', 'МБ', 'ГБ'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  };

  const updateFileProgress = (
    index: number,
    progress: ChunkedUploadProgress
  ) => {
    setUploadingFiles((prev) =>
      prev.map((f, i) => {
        if (i !== index) return f;

        if (progress.phase === 'encrypting') {
          return {
            ...f,
            status: 'encrypting',
            progress: progress.encryptionProgress || 0,
          };
        }

        return {
          ...f,
          status: 'uploading',
          progress: progress.percent,
          chunksInfo: `${progress.uploadedChunks}/${progress.totalChunks} чанков`,
        };
      })
    );
  };

  const uploadFile = async (uploadingFile: UploadingFile, index: number) => {
    if (uploadingFile.file.size > MAX_FILE_SIZE) {
      setUploadingFiles((prev) =>
        prev.map((f, i) =>
          i === index ? { ...f, status: 'error', error: 'Файл превышает 1 ГБ' } : f
        )
      );
      return;
    }

    try {
      const useChunkedUpload = uploadingFile.file.size > CHUNK_THRESHOLD;

      if (useChunkedUpload) {
        // Large file - use chunked upload
        if (isUnlocked) {
          await uploadLargeEncryptedFile(
            uploadingFile.file,
            encryptFileData,
            (progress) => updateFileProgress(index, progress)
          );
        } else {
          await uploadLargeFile(
            uploadingFile.file,
            (progress) => updateFileProgress(index, progress)
          );
        }
      } else {
        // Small file - use single request upload
        if (isUnlocked) {
          setUploadingFiles((prev) =>
            prev.map((f, i) => (i === index ? { ...f, status: 'encrypting' } : f))
          );

          const encryptedResult = await encryptFileData(uploadingFile.file);

          setUploadingFiles((prev) =>
            prev.map((f, i) => (i === index ? { ...f, status: 'uploading' } : f))
          );

          await filesApi.uploadEncrypted(
            {
              encryptedBlob: encryptedResult.encryptedBlob,
              encryptionIv: encryptedResult.iv,
              encryptionSalt: encryptedResult.salt,
              encryptedName: encryptedResult.encryptedName,
              encryptedNameIv: encryptedResult.encryptedNameIv,
              originalName: uploadingFile.file.name,
              originalMimeType: uploadingFile.file.type || 'application/octet-stream',
            },
            (progress) => {
              setUploadingFiles((prev) =>
                prev.map((f, i) => (i === index ? { ...f, progress } : f))
              );
            }
          );
        } else {
          setUploadingFiles((prev) =>
            prev.map((f, i) => (i === index ? { ...f, status: 'uploading' } : f))
          );

          await filesApi.upload(uploadingFile.file, (progress) => {
            setUploadingFiles((prev) =>
              prev.map((f, i) => (i === index ? { ...f, progress } : f))
            );
          });
        }
      }

      setUploadingFiles((prev) =>
        prev.map((f, i) => (i === index ? { ...f, status: 'done', progress: 100 } : f))
      );
      onUploadComplete();
    } catch (err) {
      const axiosError = err as AxiosError<ApiError>;
      const errorMessage = axiosError.response?.data?.detail || (err as Error).message || 'Ошибка загрузки';
      setUploadingFiles((prev) =>
        prev.map((f, i) => (i === index ? { ...f, status: 'error', error: errorMessage } : f))
      );
    }
  };

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;

    const newFiles: UploadingFile[] = Array.from(files).map((file) => ({
      file,
      progress: 0,
      status: 'pending' as const,
    }));

    const startIndex = uploadingFiles.length;
    setUploadingFiles((prev) => [...prev, ...newFiles]);

    for (let i = 0; i < newFiles.length; i++) {
      await uploadFile(newFiles[i], startIndex + i);
    }
  };

  const handleDragOver = (e: DragEvent) => {
    e.preventDefault();
    setIsDragOver(true);
  };

  const handleDragLeave = (e: DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
  };

  const handleDrop = (e: DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    handleFiles(e.dataTransfer.files);
  };

  const handleFileSelect = (e: ChangeEvent<HTMLInputElement>) => {
    handleFiles(e.target.files);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const clearCompleted = () => {
    setUploadingFiles((prev) => prev.filter((f) => f.status !== 'done' && f.status !== 'error'));
  };

  const getStatusText = (file: UploadingFile) => {
    switch (file.status) {
      case 'encrypting':
        return 'Шифрование...';
      case 'uploading':
        if (file.chunksInfo) {
          return `Загрузка... (${file.chunksInfo})`;
        }
        return 'Загрузка...';
      case 'done':
        return 'Загружено';
      default:
        return '';
    }
  };

  return (
    <div>
      <div
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={() => fileInputRef.current?.click()}
        className={`border-2 border-dashed rounded-lg p-8 text-center cursor-pointer transition-colors ${
          isDragOver
            ? 'border-blue-500 bg-blue-50'
            : 'border-gray-300 hover:border-gray-400'
        }`}
      >
        <input
          type="file"
          ref={fileInputRef}
          onChange={handleFileSelect}
          className="hidden"
          multiple
        />
        <div className="text-gray-600">
          <p className="font-medium">Перетащите файлы сюда</p>
          <p className="text-sm text-gray-500 mt-1">или нажмите для выбора</p>
          <p className="text-xs text-gray-400 mt-2">Максимальный размер файла: 1 ГБ</p>
          {isUnlocked && (
            <p className="text-xs text-green-600 mt-1 flex items-center justify-center gap-1">
              <svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
              </svg>
              Файлы будут зашифрованы
            </p>
          )}
        </div>
      </div>

      {uploadingFiles.length > 0 && (
        <div className="mt-4">
          <div className="flex justify-between items-center mb-2">
            <span className="text-sm font-medium text-gray-700">Загрузки</span>
            <button
              onClick={clearCompleted}
              className="text-xs text-gray-500 hover:text-gray-700"
            >
              Очистить
            </button>
          </div>
          <div className="space-y-2">
            {uploadingFiles.map((file, index) => (
              <div key={index} className="bg-gray-50 rounded-md p-3">
                <div className="flex justify-between items-center mb-1">
                  <span className="text-sm text-gray-700 truncate max-w-[200px]">
                    {file.file.name}
                  </span>
                  <span className="text-xs text-gray-500">
                    {formatBytes(file.file.size)}
                  </span>
                </div>
                {(file.status === 'encrypting' || file.status === 'uploading') && (
                  <div>
                    <div className="w-full bg-gray-200 rounded-full h-1.5">
                      <div
                        className={`h-1.5 rounded-full transition-all ${
                          file.status === 'encrypting' ? 'bg-yellow-500' : 'bg-blue-600'
                        }`}
                        style={{ width: file.status === 'encrypting' ? '100%' : `${file.progress}%` }}
                      />
                    </div>
                    <span className="text-xs text-gray-500 mt-1">
                      {getStatusText(file)} {file.status === 'uploading' && `${file.progress}%`}
                    </span>
                  </div>
                )}
                {file.status === 'done' && (
                  <span className="text-xs text-green-600">{getStatusText(file)}</span>
                )}
                {file.status === 'error' && (
                  <span className="text-xs text-red-600">{file.error}</span>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
