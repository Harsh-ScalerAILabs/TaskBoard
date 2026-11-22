// Each test gets its own throwaway database on the local Docker Postgres (docker compose up -d).
import pg from 'pg';
import { randomBytes } from 'node:crypto';
import { LOCAL_DATABASE_URL } from '../src/db.js';
const base=process.env.TEST_DATABASE_URL||LOCAL_DATABASE_URL;
async function admin(sql){const client=new pg.Client({connectionString:base});await client.connect();try{await client.query(sql);}finally{await client.end();}}
export async function freshDatabase(){
 const name='taskboard_test_'+randomBytes(6).toString('hex');
 await admin(`CREATE DATABASE ${name}`);
 const url=new URL(base);url.pathname='/'+name;
 return {url:url.href,drop:()=>admin(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`)};
}
export async function sql(url,text,params=[]){
 const client=new pg.Client({connectionString:url});await client.connect();
 try{return (await client.query(text,params)).rows;}finally{await client.end();}
}
