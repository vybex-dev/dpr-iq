import {
  GoogleAuthProvider,
  signInWithPopup,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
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

// ─── Judge / demo access ──────────────────────────────────────────────────────
// A shared, clearly-labelled demo account so reviewers can explore without a
// Google login. Credentials are public by design (NEXT_PUBLIC_*); the account
// holds only sample data. Requires the Email/Password provider in Firebase Auth.
export const DEMO_EMAIL =
  process.env.NEXT_PUBLIC_DEMO_EMAIL || "judge@dpr-iq.demo";
const DEMO_PASSWORD = process.env.NEXT_PUBLIC_DEMO_PASSWORD || "DprIQ-Judge-2026";

export async function signInAsDemo(): Promise<FirebaseUser> {
  let user: FirebaseUser;
  try {
    user = (await signInWithEmailAndPassword(auth, DEMO_EMAIL, DEMO_PASSWORD)).user;
  } catch (err) {
    const code = (err as { code?: string }).code ?? "";
    if (code === "auth/user-not-found" || code === "auth/invalid-credential") {
      // First use: create the demo account.
      user = (await createUserWithEmailAndPassword(auth, DEMO_EMAIL, DEMO_PASSWORD)).user;
    } else {
      throw err;
    }
  }
  setSessionCookie(true);
  try {
    const userRef = doc(db, "users", user.uid);
    if (!(await getDoc(userRef)).exists()) {
      await setDoc(userRef, {
        uid: user.uid,
        email: user.email,
        displayName: "Judge (Demo)",
        photoURL: null,
        createdAt: serverTimestamp(),
      });
    }
  } catch (err) {
    console.warn("Demo profile upsert skipped:", err);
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
