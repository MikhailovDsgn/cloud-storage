import { useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { useCrypto } from '../../context/CryptoContext';
import { authApi } from '../../services/api';
import UnlockModal from '../ui/UnlockModal';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Б';
  const k = 1024;
  const sizes = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export default function Header() {
  const { user, logout } = useAuth();
  const { isUnlocked, unlock, lock } = useCrypto();
  const [isModalOpen, setIsModalOpen] = useState(false);

  const handleUnlock = async (password: string): Promise<boolean> => {
    try {
      const salt = await authApi.getEncryptionSalt();
      return await unlock(password, salt);
    } catch (error) {
      console.error('Failed to get encryption salt:', error);
      return false;
    }
  };

  const handleLogout = () => {
    lock(); // Lock encryption on logout
    logout();
  };

  return (
    <>
      <header className="bg-white shadow">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center py-4">
            <div className="flex items-center">
              <h1 className="text-xl font-bold text-gray-900">VibeCloud</h1>
            </div>
            {user && (
              <div className="flex items-center space-x-4">
                {/* Encryption status button */}
                <button
                  onClick={() => isUnlocked ? lock() : setIsModalOpen(true)}
                  className={`flex items-center space-x-1 text-sm px-3 py-1 rounded-md transition-colors ${
                    isUnlocked
                      ? 'text-green-600 bg-green-50 hover:bg-green-100'
                      : 'text-yellow-600 bg-yellow-50 hover:bg-yellow-100'
                  }`}
                  title={isUnlocked ? 'Шифрование разблокировано' : 'Разблокировать шифрование'}
                >
                  {isUnlocked ? (
                    <>
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z" />
                      </svg>
                      <span>Разблокировано</span>
                    </>
                  ) : (
                    <>
                      <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                      </svg>
                      <span>Заблокировано</span>
                    </>
                  )}
                </button>

                <div className="text-sm text-gray-600">
                  <span className="font-medium">{user.email}</span>
                </div>
                <div className="text-sm text-gray-500">
                  {formatBytes(user.storage_used)} / {formatBytes(user.storage_quota)}
                </div>
                <button
                  onClick={handleLogout}
                  className="text-sm text-gray-600 hover:text-gray-900 px-3 py-1 rounded-md hover:bg-gray-100"
                >
                  Выйти
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      <UnlockModal
        isOpen={isModalOpen}
        onClose={() => setIsModalOpen(false)}
        onUnlock={handleUnlock}
      />
    </>
  );
}
