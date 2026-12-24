// Test only. Use individual definitions in a prebuilt synthetic schema.
// Never submit a migration transaction, extension, publication or scheduler DDL.
const fs = require('node:fs')
const read = file => fs.readFileSync(file,'utf8').replace(/\r/g,'')
const sql = read('supabase/migrations/20261223120000_match_room_publication.sql')
const cron = read('supabase/migrations/20261223120100_match_room_cron.sql')
const blocks = [...sql.matchAll(/^create (?:or replace )?function public\.\w+\([\s\S]*? as (\$\w+\$)[\s\S]*?\1;|^create trigger guard_room_schedule[\s\S]*?;|^(?:grant execute|revoke all) on function [^;]+;/gim)]
const routines = blocks.map(m=>m[0]).join('\n')
if ((routines.match(/^create (?:or replace )?function/gim)||[]).length !== 6 ||
    /^(?:commit;|begin;|alter |do |create extension)/im.test(routines)) throw Error('Unexpected room fixture')
module.exports = {
 fixture: {baseline: read('tests/room-baseline.sql'), routines},
 guard: sql.match(/do \$guard\$[\s\S]*?end \$guard\$;/)[0],
 cronCheck: cron.match(/select from cron.job where jobid=[\s\S]*?active is true/)[0]
   .replace('cron.job','mock_jobs').replace('jobid=registered','jobid=1')
}
