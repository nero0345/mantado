// Settings in sub pages (D-182): the groups the user chose, "Admin" only for admins.
import { describe, expect, it } from 'vitest';
import { settingsGroups, settingsSectionTitle } from './SettingsPage.tsx';

const outline = (admin: boolean) => settingsGroups({ admin }).map((g) => [g.title, g.rows.map((r) => r.section)]);

describe('settings overview', () => {
  it('groups account, appearance and tasks for everyone', () => {
    expect(outline(false)).toEqual([
      ['Konto', ['profile', 'security', 'devices', 'keys', 'storage']],
      ['Darstellung', ['appearance']],
      ['Aufgaben', ['notifications', 'reminders', 'labels']],
    ]);
  });

  it('adds the admin group with users, invitations, backup and wiping only for admins', () => {
    expect(outline(true).at(-1)).toEqual(['Admin', ['users', 'invites', 'backup', 'wipe']]);
  });

  it('opens only sub pages that exist for this user', () => {
    expect(settingsSectionTitle('notifications', false)).toBe('Benachrichtigungen');
    expect(settingsSectionTitle('apps', false)).toBe('Android-App und Uhr');
    expect(settingsSectionTitle('users', false)).toBeNull();
    expect(settingsSectionTitle('wipe', false)).toBeNull();
    expect(settingsSectionTitle('wipe', true)).toBe('Alles löschen');
    expect(settingsSectionTitle('nonsense', true)).toBeNull();
  });
});
