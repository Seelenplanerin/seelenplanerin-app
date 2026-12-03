import { describe, it, expect, vi } from 'vitest';
import { databaseErrorSummary, isRetryableDatabaseConnectionError, canReplayDatabaseRead, logSafeDatabaseFailure, requireMysqlDatabaseUrl } from '../server/database-errors';
describe('sichere Datenbankdiagnose ohne Netzwerk', () => {
  it.each(['ECONNRESET','ECONNREFUSED','ETIMEDOUT','EPIPE','ENOTFOUND','EAI_AGAIN','PROTOCOL_CONNECTION_LOST'])('erkennt den echten Verbindungsfehler %s unter ORM-Hüllen', code => {
    expect(isRetryableDatabaseConnectionError({message:'Failed query',cause:{code}})).toBe(true);
  });
  it.each(['ER_NO_SUCH_TABLE','ER_BAD_FIELD_ERROR','ER_ACCESS_DENIED_ERROR','ER_PARSE_ERROR','ER_DUP_ENTRY'])('wiederholt %s nicht als Verbindungsfehler', code => {
    expect(isRetryableDatabaseConnectionError({message:'Failed query',cause:{code}})).toBe(false);
  });
  it('wertet Failed query allein nicht als Verbindungsfehler', () => expect(isRetryableDatabaseConnectionError(new Error('Failed query SELECT password'))).toBe(false));
  it.each([null,undefined,'password=geheim',42,{}])('verarbeitet unbekannte Fehler sicher: %j', e => expect(databaseErrorSummary(e)).toEqual({code:'DATABASE_OPERATION_FAILED',retryableConnection:false}));
  it('beendet zyklische Fehlerketten', () => { const e: any={code:'ECONNRESET'};e.cause=e;expect(isRetryableDatabaseConnectionError(e)).toBe(true); });
  it('protokolliert keine SQL-, Parameter-, URL- oder Kennwortwerte', () => {
    const log=vi.spyOn(console,'error').mockImplementation(()=>{});
    logSafeDatabaseFailure('Abfrage',{message:'mysql://private-user:private-password@host/private-database',query:'select password',params:['private-param'],cause:{code:'ER_BAD_FIELD_ERROR',errno:1054,sqlState:'42S22',sqlMessage:'private-user'}});
    const text=JSON.stringify(log.mock.calls);expect(text).toContain('ER_BAD_FIELD_ERROR');expect(text).not.toMatch(/private-|select password|sqlMessage|params/);log.mockRestore();
  });
  it.each(['SELECT * FROM meditations','show full tables'])('darf ausschließlich bekannte Leseabfragen wiederholen: %s', sql => expect(canReplayDatabaseRead({cause:{code:'ECONNRESET',sql}})).toBe(true));
  it.each(['UPDATE users SET password = ?','INSERT INTO users VALUES (?)','DELETE FROM users','SELECT * FROM users FOR UPDATE','CALL mutate()',''])('wiederholt keine Schreib-/Sperr-/unbekannte Abfrage: %s', sql => expect(canReplayDatabaseRead({cause:{code:'ECONNRESET',sql}})).toBe(false));
  it('akzeptiert nur eine vollständige sichere MySQL-Konfiguration', () => expect(requireMysqlDatabaseUrl('mysql://user:secret@db.invalid/app')).toMatch(/^mysql:/));
  it.each([undefined,'postgres://user:secret@db.invalid/app','mysql://db.invalid/app','mysql://user:secret@db.invalid/','mysql://user:secret@db.invalid/app?ssl=%7B%22rejectUnauthorized%22%3Afalse%7D'])('lehnt falsche/unsichere Konfiguration ohne Werteleck ab', value => {expect(()=>requireMysqlDatabaseUrl(value)).toThrow();try{requireMysqlDatabaseUrl(value);}catch(e){expect(String(e)).not.toContain('secret');}});
});
