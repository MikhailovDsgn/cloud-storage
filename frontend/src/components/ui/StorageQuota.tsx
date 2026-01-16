import { useAuth } from '../../context/AuthContext';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 Б';
  const k = 1024;
  const sizes = ['Б', 'КБ', 'МБ', 'ГБ', 'ТБ'];
  const i = Math.floor(Math.log(bytes) / Math.log(k));
  return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

export default function StorageQuota() {
  const { user } = useAuth();

  if (!user) return null;

  const usedPercent = user.storage_used_percent;
  const isWarning = usedPercent >= 90;

  return (
    <div className="bg-white rounded-lg shadow p-4 mb-6">
      <div className="flex justify-between items-center mb-2">
        <h3 className="text-sm font-medium text-gray-700">Использовано хранилище</h3>
        <span className="text-sm text-gray-500">
          {formatBytes(user.storage_used)} / {formatBytes(user.storage_quota)}
        </span>
      </div>
      <div className="w-full bg-gray-200 rounded-full h-2.5">
        <div
          className={`h-2.5 rounded-full ${isWarning ? 'bg-red-500' : 'bg-blue-600'}`}
          style={{ width: `${Math.min(usedPercent, 100)}%` }}
        />
      </div>
      {isWarning && (
        <p className="mt-2 text-sm text-red-600">
          Внимание! Осталось менее 10% хранилища
        </p>
      )}
    </div>
  );
}
