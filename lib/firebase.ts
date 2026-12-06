import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";

// Firebase config for this panel: the project's registered WEB
// app ("VibeShort Admin Panel") in the same Firebase project the
// VibeShort app uses (quizistan-academy, collections prefixed
// vibeshort_). These are the public web config values supplied
// from the Firebase console — not secrets. (The Android app's own
// FirebaseOptions in lib/main.dart are separate and FROZEN.)
const firebaseConfig = {
  apiKey: "AIzaSyAwD-dF5rY_ULv9e-7uLhQKAMGQ78c93EA",
  authDomain: "quizistan-academy.firebaseapp.com",
  projectId: "quizistan-academy",
  storageBucket: "quizistan-academy.firebasestorage.app",
  messagingSenderId: "606589084724",
  appId: "1:606589084724:web:af793dde5621a9c0eb5661",
};

let app: FirebaseApp;
let authInstance: Auth;
let dbInstance: Firestore;

export function getFirebase() {
  if (!app) {
    app = getApps().length ? getApps()[0] : initializeApp(firebaseConfig);
    authInstance = getAuth(app);
    dbInstance = getFirestore(app);
  }
  return { app, auth: authInstance, db: dbInstance };
}

export const COLLECTIONS = {
  users: "vibeshort_users",
  videos: "vibeshort_videos",
  wallets: "vibeshort_wallets",
  transactions: "vibeshort_transactions",
  withdrawalRequests: "vibeshort_withdrawal_requests",
  reports: "vibeshort_reports",
  auditLogs: "vibeshort_audit_logs",
} as const;
