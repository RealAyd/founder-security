import { describe, expect, it } from 'vitest';
import { parseCsv, readRegister } from '../../src/shared/import.ts';
import { assetListInput } from '../../src/shared/model.ts';
import { registerRows, REGISTER_COLUMNS, toCsv } from '../../src/shared/reports.ts';
import { SAMPLE_DAY, sampleWorkspace } from '../../src/shared/sample.ts';

const read = (text: string, existing: string[] = []) => { const r = readRegister(text, existing); if (!r.ok) throw new Error(r.message); return r; };

describe('reading a spreadsheet', () => {
  it('copes with quotes, line breaks inside cells, semicolons and Windows line endings', () => {
    expect(parseCsv('\uFEFFAccount,Notes\r\n"Smith, Jones","He said ""hi""\nand left"\r\n')).toEqual([['Account', 'Notes'], ['Smith, Jones', 'He said "hi"\nand left']]);
    expect(parseCsv('Account;Owner\nStripe;Me')).toEqual([['Account', 'Owner'], ['Stripe', 'Me']]);
  });

  it('recognises services, and turns everyday answers into ours', () => {
    const { items } = read('Name,Owner,2FA,Renewal date\nStripe,Me,yes,03/02/2027\nMy printer,Sam,no,31/02/2027\n');
    expect(items[0]).toMatchObject({ name: 'Stripe', serviceId: 'stripe', category: 'payments', owner: 'founder', twoStep: 'on', renewsOn: '2027-02-03' });
    expect(items[1]).toMatchObject({ name: 'My printer', serviceId: null, category: 'external', owner: 'unknown', twoStep: 'off', renewsOn: null });
  });

  it('reads dates the way people in the UK write them, and says when it can’t', () => {
    const { items, undated } = read('Account,Renewal date,Notes\nA,2027-03-15,\nB,15/3/2027,\nC,15 March 2027,\nD,15th Mar 2027,\nE,12/25/2027,Ask Sam\nF,31/02/2027,\nG,n/a,\nH,15 Smarch 2027,\n');
    expect(items.map((i) => i.renewsOn)).toEqual(['2027-03-15', '2027-03-15', '2027-03-15', '2027-03-15', null, null, null, null]);
    expect(undated).toEqual(['E', 'F', 'H']);
    expect(items[4]!.notes).toBe('The file gave the renewal date as 12/25/2027. Ask Sam');
    expect(items[6]!.notes).toBe('');
  });

  it('keeps a name it can’t place as a question, in the notes', () => {
    expect(read('Account,Owner\nMy printer,Sam\n').items[0]).toMatchObject({ owner: 'unknown', notes: 'The file gave the owner as Sam.' });
  });

  it('reads back what we export, in a form the server accepts', () => {
    const ws = sampleWorkspace();
    const { items } = read(toCsv([REGISTER_COLUMNS, ...registerRows(ws, SAMPLE_DAY)]));
    expect(items).toHaveLength(ws.assets.length);
    for (const item of items) {
      const original = ws.assets.find((a) => a.name === item.name)!;
      expect(item).toMatchObject({ category: original.category, twoStep: original.twoStep, recovery: original.recovery, storage: original.storage, criticality: original.criticality, renewsOn: original.renewsOn });
    }
    expect(assetListInput.safeParse({ items }).success).toBe(true);
  });

  it('leaves out what is already in the register', () => {
    expect(read('Account\nGitHub\nStripe\nstripe', ['github'])).toMatchObject({ already: ['GitHub', 'stripe'], items: [{ name: 'Stripe' }] });
  });

  it('refuses any file with a column for secrets, whatever it is called', () => {
    for (const column of ['password', 'Password', 'login_password', 'Passcode', 'API key', 'api_key', 'Secret', 'TOTP', 'otpauth', 'Token', 'recovery codes', 'Backup code', 'CVV', 'PIN', 'private key', 'Card number']) {
      const r = readRegister(`name,url,username,${column}\nGitHub,https://github.com,me,x`, []);
      expect(r.ok, column).toBe(false);
      expect(r.ok ? '' : r.message).toContain('nothing has been sent');
    }
  });

  it('refuses a file with a key hidden in an ordinary column', () => {
    const r = readRegister(`Account,Notes\nStripe,${'sk_live_'}${'4eC39HqLyjWDarjtT1zdp7dcAAAA'}`, []);
    expect(r).toMatchObject({ ok: false, message: expect.stringContaining('Row 2') as string });
  });

  it('explains a file it cannot use', () => {
    expect(readRegister('', []).ok).toBe(false);
    expect(readRegister('Colour,Size\nred,big', [])).toMatchObject({ ok: false, message: expect.stringContaining('“Account”') as string });
  });
});
