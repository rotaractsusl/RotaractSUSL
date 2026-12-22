'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import Navbar from '../components/Navbar';
import Footer from '../components/Footer';
import { Loader2, AlertCircle, CheckCircle, Info } from 'lucide-react';
import MotionWrapper from '../components/MotionWrapper';
import { useAuth } from '../contexts/AuthContext';

import {
    signInWithEmailAndPassword,
    signInWithPopup,
    GoogleAuthProvider,
    getAdditionalUserInfo,
    deleteUser,
    setPersistence,
    browserLocalPersistence,
    sendEmailVerification
} from "firebase/auth";
import { doc, getDoc, setDoc, deleteDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import { useRouter, useSearchParams } from "next/navigation";

async function getDocByUidOrEmail(collectionName, uid, email) {
    const uidSnap = await getDoc(doc(db, collectionName, uid));
    if (uidSnap.exists()) {
        return uidSnap;
    }
    const normalizedEmail = email?.trim();
    if (normalizedEmail) {
        return await getDoc(doc(db, collectionName, normalizedEmail));
    }
    return uidSnap;
}

function LoginContent() {
    const router = useRouter();
    const searchParams = useSearchParams();
    const { user, loading: authLoading, isAdmin, isCommittee, isApproved } = useAuth();

    const [activeTab, setActiveTab] = useState('member');

    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [notice, setNotice] = useState("");
    const [loading, setLoading] = useState(false);
    const [googleLoading, setGoogleLoading] = useState(false);
    const [showResendLink, setShowResendLink] = useState(false);
    const [resendLoading, setResendLoading] = useState(false);

    useEffect(() => {
        if (authLoading) return;
        if (!user) return;
        const isVerified = !!user.emailVerified;
        const canAccessProfile = isVerified && (isAdmin || isCommittee || isApproved);
        if (isAdmin) {
            router.push('/admin');
            return;
        }
        if (canAccessProfile) {
            router.push('/profile');
        }
    }, [user, authLoading, isAdmin, isCommittee, isApproved, router]);

    useEffect(() => {
        if (searchParams.get('verified') === 'true') {
            setSuccess('Your email has been verified! You can now log in to access your member account.');
        }
        if (searchParams.get('reset') === 'success') {
            setSuccess('Your password has been reset successfully. Please log in with your new password.');
        }
    }, [searchParams]);

    const handleResendVerification = async () => {
        if (!auth.currentUser) return;
        setResendLoading(true);
        try {
            await sendEmailVerification(auth.currentUser);
            setSuccess("Verification email resent! Please check your inbox (and spam folder).");
            setShowResendLink(false);
            setError("");
        } catch (err) {
            console.error(err);
            if (err.code === 'auth/too-many-requests') {
                setError("Too many requests. Please wait a while before trying again.");
            } else {
                setError("Failed to resend email. Please try again later.");
            }
        } finally {
            setResendLoading(false);
        }
    };

    const handleSubmit = async (e) => {
        e.preventDefault();
        setLoading(true);
        setError("");
        setSuccess("");
        setNotice("");
        setShowResendLink(false);

        try {
            await setPersistence(auth, browserLocalPersistence);

            const userCredential = await signInWithEmailAndPassword(auth, email, password);
            const loggedInUser = userCredential.user;

            const adminSnap = await getDocByUidOrEmail("admins", loggedInUser.uid, loggedInUser.email);
            if (adminSnap.exists()) {
                router.push("/admin");
                return;
            }

            if (!loggedInUser.emailVerified) {
                setError("Email not verified. Please check your inbox.");
                setShowResendLink(true);
                return;
            }

            const execSnap = await getDocByUidOrEmail("executiveCommittee", loggedInUser.uid, loggedInUser.email);
            if (execSnap.exists()) {
                router.push("/profile");
                return;
            }

            const userSnap = await getDocByUidOrEmail("users", loggedInUser.uid, loggedInUser.email);
            if (userSnap.exists()) {
                router.push("/profile");
                return;
            }

            // Legacy fallback: check if user was registered in pendingRequests
            const pendingSnap = await getDocByUidOrEmail("pendingRequests", loggedInUser.uid, loggedInUser.email);
            if (pendingSnap.exists()) {
                const pendingData = pendingSnap.data();
                const newUserData = {
                    ...pendingData,
                    uid: loggedInUser.uid,
                    position: "Member",
                    status: "active",
                    joinedAt: new Date()
                };
                await setDoc(doc(db, "users", loggedInUser.uid), newUserData);
                try {
                    await deleteDoc(pendingSnap.ref);
                } catch {}
                router.push("/profile");
                return;
            }

            setError("We couldn't find an active membership for this account. Please register on the Join page.");
            await auth.signOut();
        } catch (err) {
            console.error(err);
            if (err.code === 'auth/invalid-credential') {
                setError("Invalid email or password.");
            } else {
                setError("Something went wrong. Please try again.");
            }
        } finally {
            setLoading(false);
        }
    };

    const handleGoogleLogin = async () => {
        setGoogleLoading(true);
        setError("");
        setSuccess("");
        setNotice("");
        setShowResendLink(false);

        try {
            await setPersistence(auth, browserLocalPersistence);
            const provider = new GoogleAuthProvider();
            provider.setCustomParameters({ prompt: "select_account" });

            const result = await signInWithPopup(auth, provider);
            const loggedInUser = result.user;
            const isNewUser = Boolean(getAdditionalUserInfo(result)?.isNewUser);

            const adminSnap = await getDocByUidOrEmail("admins", loggedInUser.uid, loggedInUser.email);
            if (adminSnap.exists()) {
                router.push("/admin");
                return;
            }

            const execSnap = await getDocByUidOrEmail("executiveCommittee", loggedInUser.uid, loggedInUser.email);
            if (execSnap.exists()) {
                router.push("/profile");
                return;
            }

            const userSnap = await getDocByUidOrEmail("users", loggedInUser.uid, loggedInUser.email);
            if (userSnap.exists()) {
                router.push("/profile");
                return;
            }

            // Legacy fallback: check if user was registered in pendingRequests
            const pendingSnap = await getDocByUidOrEmail("pendingRequests", loggedInUser.uid, loggedInUser.email);
            if (pendingSnap.exists()) {
                const pendingData = pendingSnap.data();
                const newUserData = {
                    ...pendingData,
                    uid: loggedInUser.uid,
                    position: "Member",
                    status: "active",
                    joinedAt: new Date()
                };
                await setDoc(doc(db, "users", loggedInUser.uid), newUserData);
                try {
                    await deleteDoc(pendingSnap.ref);
                } catch {}
                router.push("/profile");
                return;
            }

            if (isNewUser) {
                try {
                    await deleteUser(loggedInUser);
                } catch {
                    await auth.signOut();
                }
            } else {
                await auth.signOut();
            }

            setError(
                `We couldn't find an active Rotaract membership for "${loggedInUser.email || "this Google account"}". Please register on the Join page first.`
            );
        } catch (err) {
            console.error("Google login error:", err);
            if (err.code === "auth/popup-closed-by-user" || err.code === "auth/cancelled-popup-request") {
                setError("Google sign-in was cancelled.");
            } else if (err.code === "auth/popup-blocked") {
                setError("Sign-in popup was blocked by your browser. Please allow popups for this site and try again.");
            } else if (err.code === "auth/account-exists-with-different-credential") {
                setError("An account already exists with this email using a different sign-in method. Please log in with your email and password.");
            } else {
                setError(err.message || "Google sign-in failed. Please try again.");
            }
        } finally {
            setGoogleLoading(false);
        }
    };

    return (
        <div className="bg-white relative w-full min-h-screen flex flex-col">
            <Navbar currentPage="login" />

            <main className="flex-1 flex items-center justify-center px-4 pt-12 pb-20">
                <MotionWrapper className="w-full max-w-[732px]" variant="scaleUp">
                    <div className="flex mb-8">
                        <button
                            onClick={() => setActiveTab('member')}
                            className={`flex-1 py-3 font-poppins font-medium text-lg transition-colors ${activeTab === 'member'
                                ? 'bg-pink-600 text-white rounded-tl-lg rounded-tr-lg'
                                : 'bg-transparent text-black border-b-2 border-gray-200'
                                }`}
                        >
                            Member Login
                        </button>
                    </div>

                    <div className="w-full h-px bg-gray-300 mb-8"></div>

                    {success && (
                        <div className="bg-green-50 border border-green-200 text-green-700 px-4 py-3 rounded-2xl mb-8 flex items-center gap-2 font-poppins text-sm">
                            <CheckCircle size={18} />
                            {success}
                        </div>
                    )}

                    {notice && (
                        <div className="bg-blue-50 border border-blue-200 text-blue-700 px-4 py-3 rounded-2xl mb-8 flex items-center gap-2 font-poppins text-sm">
                            <Info size={18} />
                            {notice}
                        </div>
                    )}

                    {error && (
                        <div className="bg-red-50 border border-red-200 text-red-600 px-4 py-3 rounded-2xl mb-8 flex flex-col gap-2 font-poppins text-sm">
                            <div className="flex items-center gap-2">
                                <AlertCircle size={18} />
                                {error}
                            </div>
                            {showResendLink && (
                                <button
                                    type="button"
                                    onClick={handleResendVerification}
                                    disabled={resendLoading}
                                    className="text-sm font-semibold underline hover:text-red-800 self-start ml-6 disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                    {resendLoading ? "Sending..." : "Resend Verification Email"}
                                </button>
                            )}
                        </div>
                    )}

                    <form onSubmit={handleSubmit} className="space-y-8">
                        <div className="relative">
                            <div className="border border-pink-600 rounded-2xl px-6 py-5 h-[68px] flex items-center focus-within:ring-2 focus-within:ring-pink-600/20 transition-all">
                                <input
                                    type="email"
                                    value={email}
                                    onChange={(e) => setEmail(e.target.value)}
                                    className="w-full bg-transparent outline-none font-poppins text-base text-black placeholder-transparent"
                                    placeholder="Student Email"
                                    required
                                />
                            </div>
                            <label className="absolute -top-3.5 left-8 bg-white px-3 font-poppins font-medium text-pink-600 text-lg">
                                Student Email
                            </label>
                        </div>

                        <div className="relative">
                            <div className="border border-pink-600 rounded-2xl px-6 py-5 h-[68px] flex items-center focus-within:ring-2 focus-within:ring-pink-600/20 transition-all">
                                <input
                                    type="password"
                                    value={password}
                                    onChange={(e) => setPassword(e.target.value)}
                                    className="w-full bg-transparent outline-none font-poppins text-base text-black placeholder-transparent"
                                    placeholder="Password"
                                    required
                                />
                            </div>
                            <label className="absolute -top-3.5 left-8 bg-white px-3 font-poppins font-medium text-pink-600 text-lg">
                                Password
                            </label>
                        </div>

                        <div className="flex justify-end -mt-4">
                            <Link href="/forgot-password" className="font-poppins text-sm text-pink-600 font-semibold hover:underline">
                                Forgot Password?
                            </Link>
                        </div>

                        <div className="flex flex-col items-center gap-4 pt-6">
                            <button
                                type="submit"
                                disabled={loading || googleLoading}
                                className="bg-pink-600 text-white px-20 py-3.5 rounded-lg font-poppins font-medium text-lg hover:bg-[#b51b52] transition-all disabled:opacity-70 disabled:cursor-not-allowed flex items-center gap-2"
                            >
                                {loading ? (
                                    <>
                                        <Loader2 className="animate-spin" size={20} />
                                        Logging in...
                                    </>
                                ) : (
                                    "Log in"
                                )}
                            </button>

                            <div className="flex items-center gap-3 w-full max-w-sm my-1">
                                <div className="flex-1 h-px bg-gray-200" />
                                <span className="font-poppins text-xs uppercase tracking-wider text-gray-400">
                                    or
                                </span>
                                <div className="flex-1 h-px bg-gray-200" />
                            </div>

                            <button
                                type="button"
                                onClick={handleGoogleLogin}
                                disabled={googleLoading || loading}
                                className="w-full max-w-sm bg-white border border-gray-300 hover:border-pink-500 hover:bg-pink-50/40 text-gray-800 px-6 py-3 rounded-xl font-poppins font-semibold text-sm shadow-sm transition-all flex items-center justify-center gap-2.5 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {googleLoading ? (
                                    <Loader2 className="animate-spin text-pink-600" size={18} />
                                ) : (
                                    <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
                                        <path fill="#4285F4" d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17Z" />
                                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24Z" />
                                        <path fill="#FBBC05" d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14Z" />
                                        <path fill="#EA4335" d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96Z" />
                                    </svg>
                                )}
                                <span>{googleLoading ? "Signing in with Google..." : "Continue with Google"}</span>
                            </button>

                            <p className="font-poppins text-sm text-gray-500 mt-4">
                                Don&apos;t have an account?{' '}
                                <Link href="/join" className="text-pink-600 font-semibold hover:underline">
                                    Join the Club
                                </Link>
                            </p>
                        </div>
                    </form>
                </MotionWrapper>
            </main>

            <Footer />
        </div>
    );
}

export default function Login() {
    return (
        <Suspense fallback={<div className="flex items-center justify-center min-h-screen">Loading...</div>}>
            <LoginContent />
        </Suspense>
    );
}
