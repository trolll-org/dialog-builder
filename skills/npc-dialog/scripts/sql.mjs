// SPDX-License-Identifier: GPL-3.0-or-later
// Copyright (C) 2026 Trolll
/**
 * The SQL that puts a script on the server. The tool only writes the file: it has no database
 * connection, and running the SQL is left to the person who owns the server.
 */
import { toCrlf } from './langpack.mjs'

/** The original procedure and the PostgreSQL table take a script of at most this length. */
export const MAX_SCRIPT = 8000

export const DATABASES = ['mssql', 'postgres']

export function scriptSql(database, id, script) {
  // The server ends a line at CR: a script saved with LF alone would reach it as a single line
  const text = toCrlf(script).replace(/'/g, "''")
  const look = '-- 1. The script that is there now. Save the result: it is your way back.'
  const back = (table, column) => `--    It returned nothing? Then the way back is: DELETE FROM ${table} WHERE ${column} = ${id};`
  const put = '-- 2. The new script. The server reads it at its next start.'

  if (database === 'postgres') {
    return [
      look,
      `SELECT mmid, mscripttext FROM parm.tbldialogscript WHERE mmid = ${id};`,
      back('parm.tbldialogscript', 'mmid'),
      '',
      put,
      'BEGIN;',
      `UPDATE parm.tbldialogscript SET mscripttext = '${text}', muptdate = localtimestamp WHERE mmid = ${id};`,
      `INSERT INTO parm.tbldialogscript (mmid, mscripttext) SELECT ${id}, '${text}'`,
      `WHERE NOT EXISTS (SELECT 1 FROM parm.tbldialogscript WHERE mmid = ${id});`,
      'COMMIT;',
      '',
    ].join('\r\n')
  }
  return [
    look,
    `SELECT [mMId], [mScriptText] FROM [dbo].[TblDialogScript] WHERE [mMId] = ${id};`,
    back('[dbo].[TblDialogScript]', '[mMId]'),
    '',
    put,
    `IF EXISTS (SELECT 1 FROM [dbo].[TblDialogScript] WHERE [mMId] = ${id})`,
    `    UPDATE [dbo].[TblDialogScript] SET [mScriptText] = '${text}', [mUptDate] = GETDATE() WHERE [mMId] = ${id};`,
    'ELSE',
    `    INSERT INTO [dbo].[TblDialogScript] ([mMId], [mScriptText]) VALUES (${id}, '${text}');`,
    '',
  ].join('\r\n')
}
