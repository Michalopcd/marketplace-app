import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { login, logout, register } from '../../services/authService'
import type { AuthUser, RegisterResult } from '../../types/auth'
import { AUTH_ERROR_MESSAGES, AuthError } from '../../utils/authErrors'

/**
 * Who is signed in (Sprint 3, Issue #23). Only the serializable `AuthUser` lives here.
 * `checking` lasts until Firebase reports the session for the first time, so a
 * signed-in user is not sent to the login page while the session is being restored.
 */
export type AuthStatus = 'checking' | 'authenticated' | 'unauthenticated'

export interface AuthState {
  status: AuthStatus
  user: AuthUser | null
  error: string | null
}

export const initialAuthState: AuthState = {
  status: 'checking',
  user: null,
  error: null,
}

export const AUTH_UNAVAILABLE_MESSAGE =
  'Logowanie jest chwilowo niedostępne. Spróbuj ponownie później.'

/* Selectors and thunks are typed against the slice so it doesn't import the store (no cycles). */
interface StateWithAuth {
  auth: AuthState
}

interface Credentials {
  email: string
  password: string
}

interface Registration extends Credentials {
  name: string
}

/** The Polish message to show; anything that is not an AuthError gets the generic one. */
function toMessage(error: unknown): string {
  return error instanceof AuthError ? error.message : AUTH_ERROR_MESSAGES.unknown
}

export const registerUser = createAsyncThunk<
  RegisterResult,
  Registration,
  { state: StateWithAuth; rejectValue: string }
>('auth/register', async ({ name, email, password }, { rejectWithValue }) => {
  try {
    return await register(name, email, password)
  } catch (error) {
    return rejectWithValue(toMessage(error))
  }
})

export const loginUser = createAsyncThunk<
  AuthUser,
  Credentials,
  { state: StateWithAuth; rejectValue: string }
>('auth/login', async ({ email, password }, { rejectWithValue }) => {
  try {
    return await login(email, password)
  } catch (error) {
    return rejectWithValue(toMessage(error))
  }
})

export const logoutUser = createAsyncThunk<void, void, { state: StateWithAuth; rejectValue: string }>(
  'auth/logout',
  async (_, { rejectWithValue }) => {
    try {
      await logout()
    } catch (error) {
      return rejectWithValue(toMessage(error))
    }
  },
)

function signIn(state: AuthState, user: AuthUser) {
  state.status = 'authenticated'
  state.user = user
}

function signOut(state: AuthState) {
  state.status = 'unauthenticated'
  state.user = null
}

const authSlice = createSlice({
  name: 'auth',
  initialState: initialAuthState,
  reducers: {
    /** Dispatched by useAuthListener on every Firebase sign-in, sign-out and session restore. */
    authStateChanged(state, action: PayloadAction<AuthUser | null>) {
      const user = action.payload
      if (!user) {
        signOut(state)
        state.error = null
        return
      }
      const sameUser = state.user?.uid === user.uid ? state.user : null
      // A message belongs to the user it was shown to. For the same user it is kept
      // (it may be the profileError warning from registration).
      if (!sameUser) state.error = null
      // After registration Firebase reports the new user before updateProfile saves the
      // name, and does not report again. Whichever comes first, that event or
      // registerUser.fulfilled, a known name for the same uid is never replaced by null.
      const knownName = sameUser ? sameUser.displayName : null
      signIn(state, { ...user, displayName: user.displayName ?? knownName })
    },
    /** Firebase Auth could not start (e.g. missing configuration): stop "checking". */
    authUnavailable(state) {
      signOut(state)
      state.error = AUTH_UNAVAILABLE_MESSAGE
    },
    authErrorCleared(state) {
      state.error = null
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(registerUser.pending, (state) => {
        state.error = null
      })
      .addCase(registerUser.fulfilled, (state, action) => {
        // The service returns the user after updateProfile: the final word on the name.
        signIn(state, action.payload.user)
        state.error = action.payload.profileError
      })
      .addCase(registerUser.rejected, (state, action) => {
        state.error = action.payload ?? AUTH_ERROR_MESSAGES.unknown
      })
      .addCase(loginUser.pending, (state) => {
        state.error = null
      })
      .addCase(loginUser.fulfilled, (state, action) => {
        signIn(state, action.payload)
      })
      .addCase(loginUser.rejected, (state, action) => {
        state.error = action.payload ?? AUTH_ERROR_MESSAGES.unknown
      })
      .addCase(logoutUser.pending, (state) => {
        state.error = null
      })
      .addCase(logoutUser.fulfilled, (state) => {
        signOut(state)
      })
      .addCase(logoutUser.rejected, (state, action) => {
        state.error = action.payload ?? AUTH_ERROR_MESSAGES.unknown
      })
  },
})

export const { authStateChanged, authUnavailable, authErrorCleared } = authSlice.actions
export const authReducer = authSlice.reducer

export const selectAuthStatus = (state: StateWithAuth) => state.auth.status
export const selectCurrentUser = (state: StateWithAuth) => state.auth.user
export const selectAuthError = (state: StateWithAuth) => state.auth.error
