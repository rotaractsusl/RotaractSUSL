// app/contexts/AuthContext.tsx
"use client";

import {
  createContext,
  useContext,
  useEffect,
  useState,
  ReactNode,
} from "react";
import { onAuthStateChanged, User } from "firebase/auth";
import { doc, getDoc, setDoc, deleteDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

interface AuthContextType {
  user: User | null;
  isAdmin: boolean;
  isCommittee: boolean;
  isApproved: boolean;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType>({
  user: null,
  isAdmin: false,
  isCommittee: false,
  isApproved: false,
  loading: true,
});

async function getDocByUidOrEmail(
  collectionName: string,
  uid: string,
  email: string | null
) {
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

export const AuthProvider = ({ children }: { children: ReactNode }) => {
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isCommittee, setIsCommittee] = useState(false);
  const [isApproved, setIsApproved] = useState(false);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setLoading(true);
      if (currentUser) {
        setUser(currentUser);
        try {
          // Check if user is an admin (UID first, then email doc ID fallback)
          const adminDoc = await getDocByUidOrEmail(
            "admins",
            currentUser.uid,
            currentUser.email
          );
          setIsAdmin(adminDoc.exists());

          // Check if user is a committee member
          const committeeDoc = await getDocByUidOrEmail(
            "executiveCommittee",
            currentUser.uid,
            currentUser.email
          );
          setIsCommittee(committeeDoc.exists());

          // Check if user is approved (in users collection)
          const approvedDoc = await getDocByUidOrEmail(
            "users",
            currentUser.uid,
            currentUser.email
          );
          let approved = approvedDoc.exists();

          // Auto-migrate legacy pending request if verified
          if (!approved && currentUser.emailVerified) {
            const pendingDoc = await getDocByUidOrEmail(
              "pendingRequests",
              currentUser.uid,
              currentUser.email
            );
            if (pendingDoc.exists()) {
              const pendingData = pendingDoc.data();
              await setDoc(doc(db, "users", currentUser.uid), {
                ...pendingData,
                uid: currentUser.uid,
                position: "Member",
                status: "active",
                joinedAt: new Date(),
              });
              try {
                await deleteDoc(pendingDoc.ref);
              } catch {}
              approved = true;
            }
          }

          setIsApproved(approved);
        } catch (error) {
          console.error("Error verifying user roles:", error);
          setIsAdmin(false);
          setIsCommittee(false);
          setIsApproved(false);
        }
      } else {
        setUser(null);
        setIsAdmin(false);
        setIsCommittee(false);
        setIsApproved(false);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  return (
    <AuthContext.Provider
      value={{ user, isAdmin, isCommittee, isApproved, loading }}
    >
      {children}
    </AuthContext.Provider>
  );
};

export const useAuth = () => useContext(AuthContext);
