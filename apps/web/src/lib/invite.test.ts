// Invitation links (D-152).
import { describe, expect, it } from 'vitest';
import { inviteCode } from './invite.ts';

describe('invitation links', () => {
  it('read the code from the hash', () => {
    expect(inviteCode('#invite=inv_abc-123')).toBe('inv_abc-123');
    expect(inviteCode('#invite=inv%5Fabc')).toBe('inv_abc');
  });

  it('ignore other hashes, empty and broken codes', () => {
    expect(inviteCode('')).toBeNull();
    expect(inviteCode('#task=1')).toBeNull();
    expect(inviteCode('#invite=')).toBeNull();
    expect(inviteCode('#invite=%E0%A4%A')).toBeNull();
  });
});
