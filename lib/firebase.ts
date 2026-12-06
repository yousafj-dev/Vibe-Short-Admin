import { initializeApp, getApps, type FirebaseApp } from "firebase/app";
import { getAuth, type Auth } from "firebase/auth";
import { getFirestore, type Firestore } from "firebase/firestore";

// Firebase config copied EXACTLY from the VibeShort app
// (lib/main.dart, FirebaseOptions — those values are FROZEN in
// the app and must not be changed there; this panel talks to the
// same project: quizistan-academy, collections prefixed
// vibeshort_). The appId below is the app's registered Android
// app id, which is what the app itself uses.
const firebaseConfig = {
  apiKey: "AIzaSyDh2Hx5CP_XI80d3NCtjkf5lD1zi71Gpz8",
  authDomain: "quizistan-academy.firebaseapp.com",
  projectId: "quizistan-academy",
  storageBucket: "quizistan-academy.firebasestorage.app",
  messagingSenderId: "606589084724",
  appId: "1:606589084724:android:f25634e87b5f0740eb5661",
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
