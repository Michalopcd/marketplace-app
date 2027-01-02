
import { createAsyncThunk, createSlice, type PayloadAction } from '@reduxjs/toolkit'
import { login, logout, register } from '../../services/authService'
import type { ProfileCheckResult } from '../../services/usersService'
import { ensureUserProfile } from '../../services/usersService'
import type { AuthUser, RegisterResult, SessionProfileUpdate } from '../../types/auth'
import { AUTH_ERROR_MESSAGES, AuthError } from '../../utils/authErrors'

export type AuthStatus = 'checking' | 'authenticated' | 'unauthenticated'

export type ProfileStatus =
  | 'unknown'
  | 'checking'
  | 'repairing'
  | 'ready'
  | 'missing'
  | 'error'

interface ActiveProfileRepair {
  uid: string
  requestId: string
}

/** The auth listener's profile check whose result is still awaited (Issue #67). */
interface ActiveProfileCheck {
  uid: string
  checkId: string
}

/** One step of a profile check: `checking` when it starts, then its result. */
export interface ProfileCheckUpdate {
  uid: string
  checkId: string
  result: ProfileCheckResult | 'checking'
  avatarUrl?: string | null
}

export interface AuthState {
  status: AuthStatus
  user: AuthUser | null
  error: string | null
  profileStatus: ProfileStatus
  /** Photo from `/users/{uid}` (Issue #84), for the header; left out until the profile was read. */
  avatarUrl?: string | null
  activeProfileRepair?: ActiveProfileRepair
  activeProfileCheck?: ActiveProfileCheck
  /**
   * The account whose profile this session itself confirmed (registration or a
   * repair): a later Auth event for it needs no check (D2). Never kept across a
   * sign-out or an account change, so the uid alone is never enough.
   */
  profileConfirmedFor?: string
}

export const initialAuthState: AuthState = {
  status: 'checking',
  user: null,
  error: null,
  profileStatus: 'unknown',
}

export const AUTH_UNAVAILABLE_MESSAGE =
  'Logowanie jest chwilowo niedostępne. Spróbuj ponownie później.'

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

function toMessage(error: unknown): string {
  return error instanceof AuthError
    ? error.message
    : AUTH_ERROR_MESSAGES.unknown
}

export const registerUser = createAsyncThunk<
  RegisterResult,
  Registration,
  { state: StateWithAuth; rejectValue: string }
>(
  'auth/register',
  async ({ name, email, password }, { rejectWithValue }) => {
    try {
      return await register(name, email, password)
    } catch (error) {
      return rejectWithValue(toMessage(error))
    }
  },
)

export const loginUser = createAsyncThunk<
  AuthUser,
  Credentials,
  { state: StateWithAuth; rejectValue: string }
>(
  'auth/login',
  async ({ email, password }, { rejectWithValue }) => {
    try {
      return await login(email, password)
    } catch (error) {
      return rejectWithValue(toMessage(error))
    }
  },
)

export const logoutUser = createAsyncThunk<
  void,
  void,
  { state: StateWithAuth; rejectValue: string }
>(
  'auth/logout',
  async (_, { rejectWithValue }) => {
    try {
      await logout()
    } catch (error) {
      return rejectWithValue(toMessage(error))
    }
  },
)

interface RetryResult {
  uid: string
  avatarUrl: string | null
}

interface RetryRejection {
  uid: string
  message: string
}

export const retryProfileCreation = createAsyncThunk<
  RetryResult,
  string,
  { state: StateWithAuth; rejectValue: RetryRejection }
>(
  'auth/retryProfile',
  async (name, { getState, rejectWithValue }) => {
    const uid = getState().auth.user?.uid

    if (!uid) {
      return rejectWithValue({
        uid: '',
        message: 'Użytkownik nie jest zalogowany.',
      })
    }

    try {
      return { uid, avatarUrl: await ensureUserProfile(uid, name) }
    } catch {
      return rejectWithValue({
        uid,
        message: 'Nie udało się utworzyć profilu sprzedającego.',
      })
    }
  },
  {
    condition: (_, { getState }) => {
      const { auth } = getState()

      return (
        auth.status === 'authenticated' &&
        auth.user !== null &&
        auth.profileStatus !== 'repairing' &&
        auth.activeProfileRepair === undefined
      )
    },
  },
)

function signIn(state: AuthState, user: AuthUser) {
  state.status = 'authenticated'
  state.user = user
}

function clearProfileRepair(state: AuthState) {
  delete state.activeProfileRepair
}

/** Another account or a sign-out: earlier checks are void, nothing stays confirmed. */
function forgetProfile(state: AuthState) {
  clearProfileRepair(state)
  delete state.activeProfileCheck
  delete state.profileConfirmedFor
  delete state.avatarUrl
}

/** A photo saved in this session is newer than a read that started before the save. */
function avatarRead(state: AuthState, avatarUrl: string | null | undefined) {
  if (state.avatarUrl === undefined && avatarUrl !== undefined) state.avatarUrl = avatarUrl
}

/** A newer, certain answer about the profile voids the running check. */
function profileSettled(state: AuthState, uid: string, status: 'ready' | 'error') {
  delete state.activeProfileCheck
  state.profileStatus = status
  if (status === 'ready') state.profileConfirmedFor = uid
}

function signOut(state: AuthState) {
  state.status = 'unauthenticated'
  state.user = null
  state.profileStatus = 'unknown'
  forgetProfile(state)
}

function isCurrentRepair(
  state: AuthState,
  uid: string,
  requestId: string,
): boolean {
  return (
    state.status === 'authenticated' &&
    state.user?.uid === uid &&
    state.profileStatus === 'repairing' &&
    state.activeProfileRepair?.uid === uid &&
    state.activeProfileRepair.requestId === requestId
  )
}

const authSlice = createSlice({
  name: 'auth',
  initialState: initialAuthState,

  reducers: {
    authStateChanged(state, action: PayloadAction<AuthUser | null>) {
      const user = action.payload

      if (!user) {
        signOut(state)
        state.error = null
        return
      }

      const sameUser =
        state.user?.uid === user.uid ? state.user : null

      if (!sameUser) {
        state.error = null
        state.profileStatus = 'unknown'
        forgetProfile(state)
      }

      const knownName = sameUser
        ? sameUser.displayName
        : null

      signIn(state, {
        ...user,
        displayName: user.displayName ?? knownName,
      })
    },

    /** The profile page saved a new name or photo (Issue #57). */
    sessionProfileUpdated(state, action: PayloadAction<SessionProfileUpdate>) {
      // A save of another account (the session changed meanwhile) changes nothing.
      if (state.user?.uid !== action.payload.uid) return
      const { displayName, avatarUrl } = action.payload
      if (displayName !== undefined) state.user.displayName = displayName
      if (avatarUrl !== undefined) state.avatarUrl = avatarUrl
    },

    authUnavailable(state) {
      signOut(state)
      state.error = AUTH_UNAVAILABLE_MESSAGE
    },

    authErrorCleared(state) {
      state.error = null
    },

    /**
     * The auth listener's profile check (Issue #67): accepted only for the
     * signed-in account and only from the check that is still awaited, so a
     * late result never overwrites a newer answer (registration, repair).
     */
    profileStatusChanged(state, action: PayloadAction<ProfileCheckUpdate>) {
      const { uid, checkId, result, avatarUrl } = action.payload

      if (state.status !== 'authenticated' || state.user?.uid !== uid) {
        return
      }

      if (state.profileStatus === 'repairing') {
        return
      }

      if (result === 'checking') {
        state.activeProfileCheck = { uid, checkId }
        state.profileStatus = 'checking'
        return
      }

      const active = state.activeProfileCheck
      if (active?.uid !== uid || active.checkId !== checkId) {
        return
      }

      delete state.activeProfileCheck
      state.profileStatus = result
      avatarRead(state, avatarUrl)
    },
  },

  extraReducers: (builder) => {
    builder
      .addCase(registerUser.pending, (state) => {
        state.error = null
      })

      .addCase(registerUser.fulfilled, (state, action) => {
        const previousUid = state.user?.uid
        const newUid = action.payload.user.uid

        if (previousUid !== newUid) {
          forgetProfile(state)
        }

        signIn(state, action.payload.user)
        state.error = action.payload.displayNameError
        profileSettled(state, newUid, action.payload.firestoreError ? 'error' : 'ready')
      })

      .addCase(registerUser.rejected, (state, action) => {
        state.error =
          action.payload ?? AUTH_ERROR_MESSAGES.unknown
      })

      .addCase(loginUser.pending, (state) => {
        state.error = null
      })

      .addCase(loginUser.fulfilled, (state, action) => {
        const previousUid = state.user?.uid
        const newUid = action.payload.uid

        if (previousUid !== newUid) {
          state.profileStatus = 'unknown'
          forgetProfile(state)
        }

        signIn(state, action.payload)
      })

      .addCase(loginUser.rejected, (state, action) => {
        state.error =
          action.payload ?? AUTH_ERROR_MESSAGES.unknown
      })

      .addCase(logoutUser.pending, (state) => {
        state.error = null
      })

      .addCase(logoutUser.fulfilled, (state) => {
        signOut(state)
      })

      .addCase(logoutUser.rejected, (state, action) => {
        state.error =
          action.payload ?? AUTH_ERROR_MESSAGES.unknown
      })

      .addCase(retryProfileCreation.pending, (state, action) => {
        const uid = state.user?.uid

        if (!uid || state.status !== 'authenticated') {
          return
        }

        state.activeProfileRepair = {
          uid,
          requestId: action.meta.requestId,
        }

        state.profileStatus = 'repairing'
      })

      .addCase(retryProfileCreation.fulfilled, (state, action) => {
        if (
          !isCurrentRepair(
            state,
            action.payload.uid,
            action.meta.requestId,
          )
        ) {
          return
        }

        clearProfileRepair(state)
        profileSettled(state, action.payload.uid, 'ready')
        avatarRead(state, action.payload.avatarUrl)
      })

      .addCase(retryProfileCreation.rejected, (state, action) => {
        if (!action.payload) {
          return
        }

        if (
          !isCurrentRepair(
            state,
            action.payload.uid,
            action.meta.requestId,
          )
        ) {
          return
        }

        state.profileStatus = 'error'
        clearProfileRepair(state)
      })
  },
})

export const {
  authStateChanged,
  authUnavailable,
  authErrorCleared,
  profileStatusChanged,
  sessionProfileUpdated,
} = authSlice.actions

export const authReducer = authSlice.reducer

export const selectAuthStatus = (state: StateWithAuth) =>
  state.auth.status

export const selectCurrentUser = (state: StateWithAuth) =>
  state.auth.user

export const selectAvatarUrl = (state: StateWithAuth) =>
  state.auth.avatarUrl

export const selectAuthError = (state: StateWithAuth) =>
  state.auth.error

export const selectProfileStatus = (state: StateWithAuth) =>
  state.auth.profileStatus

/** This session confirmed the profile of `uid` itself (registration or repair, D2). */
export const selectIsProfileConfirmed = (state: StateWithAuth, uid: string) =>
  state.auth.profileConfirmedFor === uid && state.auth.user?.uid === uid
