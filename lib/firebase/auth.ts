import {
  GoogleAuthProvider,
  signInWithPopup,
  signOut as firebaseSignOut,
  onAuthStateChanged,
  User as FirebaseUser,
} from "firebase/auth";
import { doc, setDoc, getDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "./config";

const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: "select_account" });

export function setSessionCookie(signedIn: boolean) {
  if (typeof document === "undefined") return;
  if (signedIn) {
    document.cookie = "__session=1; path=/; max-age=604800; SameSite=Lax";
  } else {
    document.cookie = "__session=; path=/; max-age=0; SameSite=Lax";
  }
}

// ─── Sign in with Google ──────────────────────────────────────────────────────
export async function signInWithGoogle(): Promise<FirebaseUser> {
  const result = await signInWithPopup(auth, googleProvider);
  const user = result.user;
  setSessionCookie(true);

  // Upsert user document in Firestore (non-blocking if rules are not yet open)
  try {
    const userRef = doc(db, "users", user.uid);
    const snap = await getDoc(userRef);

    if (!snap.exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        email: user.email,
        displayName: user.displayName,
        photoURL: user.photoURL,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn("Firestore user profile upsert skipped:", err);
  }

  return user;
}

// ─── Sign out ─────────────────────────────────────────────────────────────────
export async function signOut(): Promise<void> {
  setSessionCookie(false);
  await firebaseSignOut(auth);
}

// ─── Auth state listener ──────────────────────────────────────────────────────
export function onAuthChange(callback: (user: FirebaseUser | null) => void) {
  return onAuthStateChanged(auth, (user) => {
    setSessionCookie(Boolean(user));
    callback(user);
  });
}
