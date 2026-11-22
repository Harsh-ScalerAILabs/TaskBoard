// Backs up the local Docker Postgres database with pg_dump (custom format, restorable with pg_restore).
// Deployed environments rely on RDS automated backups and snapshots instead.
// Usage: npm run backup -- /path/to/new-backup.dump
import { spawn } from 'node:child_process';
import { openSync, closeSync, existsSync, rmSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

const run=(args,{stdout='inherit',stdin='ignore'}={})=>new Promise((done,failed)=>{
 const child=spawn('docker',['compose','exec','-T','db',...args],{stdio:[stdin,stdout,'inherit']});
 child.on('error',failed);child.on('close',code=>code===0?done():failed(Error(`${args[0]} exited with code ${code}`)));
});
const target=process.argv[2]&&resolve(process.argv[2]);
if(!target){console.error('Usage: npm run backup -- /path/to/new-backup.dump');process.exit(1);}
if(existsSync(target)){console.error('Choose a new backup file; existing files are never overwritten.');process.exit(1);}
const out=openSync(target,'wx',0o600);
try{
 await run(['pg_dump','-U','taskboard','-d','taskboard','--format=custom','--no-owner'],{stdout:out});
 closeSync(out);
 // Confirm the archive is readable before reporting success.
 const check=openSync(target,'r');
 try{await run(['pg_restore','--list'],{stdin:check,stdout:'ignore'});}finally{closeSync(check);}
 console.log(`Verified backup (${statSync(target).size} bytes): ${target}`);
}catch(error){
 try{closeSync(out);}catch{}
 rmSync(target,{force:true});
 console.error(`Backup failed: ${error.message}. Is the database running? Try: docker compose up -d`);
 process.exitCode=1;
}
