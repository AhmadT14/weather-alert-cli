import { MongoClient, Db } from "mongodb";
import "dotenv/config";
const MONGO_URI = process.env.MONGODB_URI || "";
const DB_NAME = "weather_db";

let client: MongoClient | null = null;
let db: Db | null = null;

export async function connectToDatabase(): Promise<Db> {
  if (db) return db;

  client = new MongoClient(MONGO_URI);
  await client.connect();
  db = client.db(DB_NAME);

  await db.collection("data").createIndex({ record_time: 1 }, { unique: true });
  await db.createCollection("alerts");

  console.log("Successfully connected to MongoDB.");
  return db;
}

export async function closeDatabaseConnection(): Promise<void> {
  if (client) {
    await client.close();
    client = null;
    db = null;
    console.log("MongoDB connection closed.");
  }
}
