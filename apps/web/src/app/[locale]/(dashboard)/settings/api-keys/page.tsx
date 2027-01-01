'use client';

import { FormEvent, useCallback, useEffect, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Copy, KeyRound, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Link } from '@/i18n/routing';
import { api } from '@/lib/api';
import { useApiErrorMessage } from '@/hooks/useApiErrorMessage';
import { useFormatDate } from '@/lib/use-format-date';
import Button from '@/components/ui/Button';
import Card from '@/components/ui/Card';
import Input from '@/components/ui/Input';

/** Must match MAX_ACTIVE_KEYS in apps/api/src/modules/agent/api-keys.service.ts. */
const MAX_ACTIVE_KEYS = 5;

interface ApiKeyRow {
  id: string;
  name: string;
  prefix: string;
  scopes: string[];
  createdAt: string | null;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

/**
 * Personal API keys for agent tools (IBM watsonx Orchestrate). The full key is shown once,
 * right after creation; the API stores only its hash. Guide: /docs/ibm-watsonx-orchestrate.
 */
export default function ApiKeysPage() {
  const t = useTranslations('settings.apiKeys');
  const formatError = useApiErrorMessage();
  const formatDate = useFormatDate();
  const [keys, setKeys] = useState<ApiKeyRow[] | null>(null);
  const [name, setName] = useState('');
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setKeys(await api.get<ApiKeyRow[]>('/api-keys'));
    } catch (error) {
      toast.error(formatError(error, t('loadError')));
      setKeys([]);
    }
  }, [formatError, t]);

  useEffect(() => {
    void load();
    // Load once on mount; `load` is stable enough for this page.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const active = (keys ?? []).filter((k) => !k.revokedAt);

  async function onCreate(e: FormEvent) {
    e.preventDefault();
    if (!name.trim()) return;
    setCreating(true);
    try {
      const created = await api.post<ApiKeyRow & { key: string }>('/api-keys', { name: name.trim() });
      setNewKey(created.key);
      setName('');
      await load();
    } catch (error) {
      toast.error(formatError(error, t('createError')));
    } finally {
      setCreating(false);
    }
  }

  async function onRevoke(id: string) {
    if (!window.confirm(t('revokeConfirm'))) return;
    try {
      await api.delete(`/api-keys/${encodeURIComponent(id)}`);
      toast.success(t('revokedToast'));
      await load();
    } catch (error) {
      toast.error(formatError(error, t('revokeError')));
    }
  }

  async function onCopy() {
    if (!newKey) return;
    try {
      await navigator.clipboard.writeText(newKey);
      toast.success(t('copied'));
    } catch {
      toast.error(t('copyError'));
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <h2 className="mb-2 flex items-center gap-2 text-lg font-semibold text-stone-900 dark:text-white">
          <KeyRound className="h-5 w-5" aria-hidden="true" />
          {t('title')}
        </h2>
        <p className="text-sm text-stone-600 dark:text-stone-400">{t('intro')}</p>
        <p className="mt-2 text-sm">
          <Link href="/docs/ibm-watsonx-orchestrate" className="font-medium text-brand-600 hover:underline dark:text-brand-400">
            {t('guide')}
          </Link>
        </p>

        <form onSubmit={onCreate} className="mt-6 flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1">
            <Input
              label={t('nameLabel')}
              placeholder={t('namePlaceholder')}
              value={name}
              maxLength={60}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          <Button type="submit" loading={creating} disabled={!name.trim() || active.length >= MAX_ACTIVE_KEYS}>
            {t('create')}
          </Button>
        </form>
        <p className="mt-2 text-xs text-stone-500 dark:text-stone-400">{t('limit', { max: MAX_ACTIVE_KEYS })}</p>

        {newKey && (
          <div role="status" className="mt-6 rounded-lg border border-amber-300 bg-amber-50 p-4 dark:border-amber-700 dark:bg-amber-950/40">
            <p className="text-sm font-medium text-amber-900 dark:text-amber-200">{t('created')}</p>
            <code className="mt-2 block break-all rounded bg-white p-2 font-mono text-xs text-stone-900 dark:bg-stone-900 dark:text-stone-100">
              {newKey}
            </code>
            <div className="mt-3 flex gap-2">
              <Button type="button" size="sm" variant="secondary" icon={<Copy className="h-4 w-4" />} onClick={onCopy}>
                {t('copy')}
              </Button>
              <Button type="button" size="sm" variant="ghost" onClick={() => setNewKey(null)}>
                {t('done')}
              </Button>
            </div>
          </div>
        )}
      </Card>

      <Card>
        <h2 className="mb-4 text-lg font-semibold text-stone-900 dark:text-white">{t('listTitle')}</h2>
        {keys === null ? null : keys.length === 0 ? (
          <p className="text-sm text-stone-600 dark:text-stone-400">{t('empty')}</p>
        ) : (
          <ul className="divide-y divide-stone-200 dark:divide-stone-700">
            {keys.map((k) => (
              <li key={k.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-medium text-stone-900 dark:text-white">{k.name}</p>
                  <p className="font-mono text-xs text-stone-500 dark:text-stone-400">{k.prefix}…</p>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {t('createdOn', { date: formatDate(k.createdAt) })} ·{' '}
                    {k.lastUsedAt ? t('lastUsed', { date: formatDate(k.lastUsedAt) }) : t('neverUsed')}
                  </p>
                </div>
                {k.revokedAt ? (
                  <span className="text-sm text-stone-500 dark:text-stone-400">{t('revoked')}</span>
                ) : (
                  <Button type="button" size="sm" variant="danger" icon={<Trash2 className="h-4 w-4" />} onClick={() => onRevoke(k.id)}>
                    {t('revoke')}
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
