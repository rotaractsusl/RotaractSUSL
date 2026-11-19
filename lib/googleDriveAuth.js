"use client";

import { initializeApp, getApps } from "firebase/app";
import {
    getAuth,
    GoogleAuthProvider,
    signInWithPopup,
    signOut,
} from "firebase/auth";

export const AUTHORIZED_DRIVE_EMAIL = "rotaractsusl@gmail.com";
const DRIVE_SCOPE = "https://www.googleapis.com/auth/drive.file";
const SESSION_STORAGE_KEY = "rotaract_drive_oauth_session";

const firebaseConfig = {
    apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
    authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
    projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
    storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
    messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
    appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID,
    measurementId: process.env.NEXT_PUBLIC_FIREBASE_MEASUREMENT_ID,
};

/**
 * Returns a secondary Firebase Auth instance dedicated solely to Google Drive OAuth
 * so connecting Drive never logs out or switches the active Admin session.
 */
function getDriveOAuthAuth() {
    const appName = "drive-oauth";
    const existing = getApps().find((a) => a.name === appName);
    const driveApp = existing || initializeApp(firebaseConfig, appName);
    return getAuth(driveApp);
}

/**
 * Saves the Google Drive OAuth token in sessionStorage (~55 min lifetime).
 */
export function storeDriveSession(accessToken, email) {
    if (typeof window === "undefined" || !accessToken) return;
    const payload = {
        accessToken,
        email,
        expiresAt: Date.now() + 55 * 60 * 1000,
    };
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(payload));
}

/**
 * Retrieves an active (non-expired) Google Drive OAuth session from sessionStorage.
 */
export function getDriveSession() {
    if (typeof window === "undefined") return null;
    try {
        const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed?.accessToken || !parsed?.expiresAt || Date.now() > parsed.expiresAt) {
            window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

export function clearDriveSession() {
    if (typeof window === "undefined") return;
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
}

/**
 * Opens a Google Sign-In popup with Drive file permissions pre-hinted for rotaractsusl@gmail.com.
 * Rejects any other Google account.
 */
export async function connectGoogleDrivePopup() {
    const driveAuth = getDriveOAuthAuth();
    const provider = new GoogleAuthProvider();
    provider.addScope(DRIVE_SCOPE);
    provider.setCustomParameters({
        login_hint: AUTHORIZED_DRIVE_EMAIL,
        prompt: "select_account consent",
    });

    const result = await signInWithPopup(driveAuth, provider);
    const signedEmail = (result.user?.email || "").toLowerCase();

    if (signedEmail !== AUTHORIZED_DRIVE_EMAIL) {
        await signOut(driveAuth);
        clearDriveSession();
        throw new Error(
            `Access denied (${signedEmail}). Only ${AUTHORIZED_DRIVE_EMAIL} is authorized to connect Google Drive.`
        );
    }

    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken;

    if (!accessToken) {
        throw new Error(
            "Google did not return a Drive access token. Please allow Google Drive permission and try again."
        );
    }

    storeDriveSession(accessToken, signedEmail);
    return { accessToken, email: signedEmail };
}

/**
 * Creates a GoogleAuthProvider configured with Drive scope for the special login on /login.
 */
export function createAuthorizedDriveGoogleProvider() {
    const provider = new GoogleAuthProvider();
    provider.addScope(DRIVE_SCOPE);
    provider.setCustomParameters({
        login_hint: AUTHORIZED_DRIVE_EMAIL,
        prompt: "select_account consent",
    });
    return provider;
}
