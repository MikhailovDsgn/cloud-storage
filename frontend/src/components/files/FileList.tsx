import { useState, useEffect } from 'react';
import { filesApi } from '../../services/api';
import { useCrypto } from '../../context/CryptoContext';
import type { FileItem } from '../../types';

interface FileListProps {
  files: FileItem[];
  onFileDeleted: () => void;
}

interface DecryptedFileInfo {
  name: string;
  mimeType: string;
}

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Б';
  const k = 1024;
  const sizes = ['Б', 'КБ', 'МБ', 'ГБ'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function formatDate(dateString: string): string {
  const date = new Date(dateString);
  return date.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function getFileIcon(mimeType: string, isEncrypted: boolean): string {
  if (isEncrypted) return '🔒';
  if (mimeType.startsWith('image/')) return '🖼️';
  if (mimeType.startsWith('video/')) return '🎬';
  if (mimeType.startsWith('audio/')) return '🎵';
  if (mimeType === 'application/pdf') return '📄';
  if (mimeType.includes('word') || mimeType.includes('document')) return '📝';
  return '📁';
}

export default function FileList({ files, onFileDeleted }: FileListProps) {
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [decryptedNames, setDecryptedNames] = useState<Record<string, DecryptedFileInfo>>({});
  const { isUnlocked, decryptFileName, decryptFileData } = useCrypto();

  // Decrypt filenames when encryption is unlocked
  useEffect(() => {
    const decryptNames = async () => {
      if (!isUnlocked) {
        setDecryptedNames({});
        return;
      }

      const newDecryptedNames: Record<string, DecryptedFileInfo> = {};

      for (const file of files) {
        if (file.is_encrypted && file.encrypted_name && file.encrypted_name_iv) {
          try {
            const decryptedName = await decryptFileName(file.encrypted_name, file.encrypted_name_iv);
            newDecryptedNames[file.id] = {
              name: decryptedName,
              mimeType: file.original_mime_type || 'application/octet-stream',
            };
          } catch (error) {
            console.error(`Failed to decrypt filename for ${file.id}:`, error);
            newDecryptedNames[file.id] = {
              name: file.name,
              mimeType: file.mime_type,
            };
          }
        }
      }

      setDecryptedNames(newDecryptedNames);
    };

    decryptNames();
  }, [files, isUnlocked, decryptFileName]);

  const getDisplayName = (file: FileItem): string => {
    if (file.is_encrypted && decryptedNames[file.id]) {
      return decryptedNames[file.id].name;
    }
    return file.name;
  };

  const getDisplayMimeType = (file: FileItem): string => {
    if (file.is_encrypted && decryptedNames[file.id]) {
      return decryptedNames[file.id].mimeType;
    }
    return file.mime_type;
  };

  const handleDownload = async (file: FileItem) => {
    setDownloadingId(file.id);
    try {
      const blob = await filesApi.download(file.id);

      let downloadBlob = blob;
      let downloadName = file.name;

      // If file is encrypted and we have the key, decrypt it
      if (file.is_encrypted && isUnlocked && file.encryption_iv) {
        try {
          const arrayBuffer = await blob.arrayBuffer();
          const decryptedData = await decryptFileData(arrayBuffer, file.encryption_iv);
          const mimeType = file.original_mime_type || 'application/octet-stream';
          downloadBlob = new Blob([decryptedData], { type: mimeType });

          // Use decrypted name if available
          if (decryptedNames[file.id]) {
            downloadName = decryptedNames[file.id].name;
          }
        } catch (decryptError) {
          console.error('Decryption failed:', decryptError);
          alert('Не удалось расшифровать файл. Проверьте пароль.');
          return;
        }
      } else if (file.is_encrypted && !isUnlocked) {
        alert('Разблокируйте шифрование для скачивания зашифрованных файлов');
        return;
      }

      const url = window.URL.createObjectURL(downloadBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = downloadName;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch {
      alert('Не удалось скачать файл');
    } finally {
      setDownloadingId(null);
    }
  };

  const handleDelete = async (file: FileItem) => {
    const displayName = getDisplayName(file);
    if (!confirm(`Удалить файл "${displayName}"?`)) return;

    setDeletingId(file.id);
    try {
      await filesApi.delete(file.id);
      onFileDeleted();
    } catch {
      alert('Не удалось удалить файл');
    } finally {
      setDeletingId(null);
    }
  };

  if (files.length === 0) {
    return (
      <div className="text-center py-8 text-gray-500">
        Нет загруженных файлов
      </div>
    );
  }

  return (
    <div className="overflow-x-auto">
      <table className="min-w-full divide-y divide-gray-200">
        <thead className="bg-gray-50">
          <tr>
            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Имя
            </th>
            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Размер
            </th>
            <th className="px-6 py-3 text-left text-xs font-medium text-gray-500 uppercase tracking-wider">
              Дата
            </th>
            <th className="px-6 py-3 text-right text-xs font-medium text-gray-500 uppercase tracking-wider">
              Действия
            </th>
          </tr>
        </thead>
        <tbody className="bg-white divide-y divide-gray-200">
          {files.map((file) => (
            <tr key={file.id} className="hover:bg-gray-50">
              <td className="px-6 py-4 whitespace-nowrap">
                <div className="flex items-center">
                  <span className="text-xl mr-3">
                    {getFileIcon(getDisplayMimeType(file), file.is_encrypted && !isUnlocked)}
                  </span>
                  <div className="flex flex-col">
                    <span className="text-sm font-medium text-gray-900 truncate max-w-[300px]">
                      {getDisplayName(file)}
                    </span>
                    {file.is_encrypted && (
                      <span className={`text-xs ${isUnlocked ? 'text-green-600' : 'text-yellow-600'}`}>
                        {isUnlocked ? 'Зашифрован (расшифрован)' : 'Зашифрован'}
                      </span>
                    )}
                  </div>
                </div>
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {formatBytes(file.size_bytes)}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-sm text-gray-500">
                {formatDate(file.created_at)}
              </td>
              <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium space-x-2">
                <button
                  onClick={() => handleDownload(file)}
                  disabled={downloadingId === file.id || (file.is_encrypted && !isUnlocked)}
                  className="text-blue-600 hover:text-blue-900 disabled:opacity-50 disabled:cursor-not-allowed"
                  title={file.is_encrypted && !isUnlocked ? 'Разблокируйте шифрование' : ''}
                >
                  {downloadingId === file.id ? 'Скачивание...' : 'Скачать'}
                </button>
                <button
                  onClick={() => handleDelete(file)}
                  disabled={deletingId === file.id}
                  className="text-red-600 hover:text-red-900 disabled:opacity-50"
                >
                  {deletingId === file.id ? 'Удаление...' : 'Удалить'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
