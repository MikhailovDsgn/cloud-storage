import { useState, useEffect, useCallback } from 'react';
import Header from '../components/layout/Header';
import StorageQuota from '../components/ui/StorageQuota';
import FileUpload from '../components/files/FileUpload';
import FileList from '../components/files/FileList';
import { filesApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import type { FileItem } from '../types';

export default function DashboardPage() {
  const [files, setFiles] = useState<FileItem[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState('');
  const { refreshUser } = useAuth();

  const loadFiles = useCallback(async () => {
    try {
      const filesList = await filesApi.list();
      setFiles(filesList);
      setError('');
    } catch {
      setError('Не удалось загрузить файлы');
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    loadFiles();
  }, [loadFiles]);

  const handleUploadComplete = async () => {
    await loadFiles();
    await refreshUser();
  };

  const handleDownloadAll = async () => {
    try {
      const blob = await filesApi.downloadAll();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'vibecloud-export.zip';
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      document.body.removeChild(a);
    } catch {
      setError('Не удалось скачать архив');
    }
  };

  return (
    <div className="min-h-screen bg-gray-50">
      <Header />
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        <StorageQuota />

        <div className="bg-white rounded-lg shadow p-6 mb-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-medium text-gray-900">Загрузить файлы</h2>
          </div>
          <FileUpload onUploadComplete={handleUploadComplete} />
        </div>

        <div className="bg-white rounded-lg shadow p-6">
          <div className="flex justify-between items-center mb-4">
            <h2 className="text-lg font-medium text-gray-900">Мои файлы</h2>
            {files.length > 0 && (
              <button
                onClick={handleDownloadAll}
                className="text-sm text-blue-600 hover:text-blue-700 font-medium"
              >
                Скачать все
              </button>
            )}
          </div>

          {error && (
            <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-md text-sm mb-4">
              {error}
            </div>
          )}

          {isLoading ? (
            <div className="text-center py-8 text-gray-500">Загрузка...</div>
          ) : (
            <FileList files={files} onFileDeleted={handleUploadComplete} />
          )}
        </div>
      </main>
    </div>
  );
}
