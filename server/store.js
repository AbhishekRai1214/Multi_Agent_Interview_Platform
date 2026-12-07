import { MongoClient } from 'mongodb';
import { createClient } from 'redis';

const mongo = process.env.MONGO_URL ? new MongoClient(process.env.MONGO_URL,{serverSelectionTimeoutMS:5000}) : null;
const db = mongo ? (await mongo.connect()).db('interview_desk') : null;
const redis = process.env.REDIS_URL ? createClient({url:process.env.REDIS_URL,socket:{connectTimeout:5000,reconnectStrategy:false}}) : null;
if (redis) {
  redis.on('error',error=>console.error('Redis:',error.message));
  await redis.connect();
}
const memory = new Map();
export const sessionAge = 60 * 60 * 24 * 7;
if (db) {
  await db.collection('sessions').createIndex({expiresAt:1},{expireAfterSeconds:0});
  await db.collection('interviews').createIndex({owner:1,creditSlot:1}, {
    unique:true,partialFilterExpression:{creditSlot:{$exists:true}}
  });
  await db.collection('interviews').createIndex({owner:1,createdAt:-1});
}

export async function get(collection,id) {
  if (collection === 'sessions' && redis) {
    const session = await redis.get(`session:${id}`);
    return session ? JSON.parse(session) : null;
  }
  const value = db ? await db.collection(collection).findOne({_id:id}) : memory.get(`${collection}:${id}`);
  if (value?.expiresAt && new Date(value.expiresAt) <= new Date()) {
    await remove(collection,id);
    return null;
  }
  return value;
}

export async function create(collection,id,value) {
  if (collection === 'sessions' && redis) return redis.set(`session:${id}`,JSON.stringify(value),{EX:sessionAge});
  if (db) {
    try { await db.collection(collection).insertOne({...value,_id:id}); }
    catch (error) { if (error.code === 11000) return false; throw error; }
  } else {
    const key = `${collection}:${id}`;
    if (memory.has(key)) return false;
    if (collection === 'interviews' && [...memory.entries()].some(([item,record])=>
      item.startsWith('interviews:') && record.owner === value.owner && record.creditSlot === value.creditSlot
    )) return false;
    memory.set(key,{...value,_id:id});
  }
  return true;
}

export async function patch(collection,id,where,changes) {
  if (db) return (await db.collection(collection).updateOne({_id:id,...where},{$set:changes})).matchedCount === 1;
  const record = memory.get(`${collection}:${id}`);
  if (!record || !Object.entries(where).every(([key,value])=>record[key] === value)) return false;
  Object.assign(record,changes);
  return true;
}

export async function remove(collection,id) {
  if (collection === 'sessions' && redis) return redis.del(`session:${id}`);
  if (db) return db.collection(collection).deleteOne({_id:id});
  return memory.delete(`${collection}:${id}`);
}

export async function interviewsFor(owner) {
  if (db) return db.collection('interviews').find({owner}).sort({createdAt:-1}).limit(50).toArray();
  return [...memory.entries()].filter(([key,value])=>key.startsWith('interviews:') && value.owner === owner).map(([,value])=>value).reverse().slice(0,50);
}
