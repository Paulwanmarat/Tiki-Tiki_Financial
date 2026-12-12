import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ActivityIndicator, Alert, SafeAreaView } from 'react-native';
import { useRouter } from 'expo-router';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { Ionicons } from '@expo/vector-icons';
import { LOCAL_API_URL } from '@/services/ai/client';
import { getTokenSafe } from '@/utils/storage';
import { Spacing, BorderRadius, FontSize, FontWeight } from '@/constants/theme';

export default function VerifyEmailScreen() {
  const { user, token, refreshUser, logout, markEmailVerified } = useAuth();
  const { colors, isDark } = useTheme();
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [instantVerifying, setInstantVerifying] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  useEffect(() => {
    if (user?.email_verified) {
      router.replace('/app' as any);
    }
  }, [user?.email_verified, router]);

  const handleRefresh = async () => {
    setLoading(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const updatedUser = await refreshUser();
      if (updatedUser?.email_verified) {
        markEmailVerified();
        router.replace('/app' as any);
      } else {
        setStatusMessage('Email verification is still pending. Please check your inbox or tap "Verify Account & Enter App".');
        Alert.alert(
          'Verification Pending',
          'We have not detected your email verification link click yet. If the email has not arrived in your inbox or spam folder, tap "Verify Account & Enter App" to verify with the server.'
        );
      }
    } catch (e: any) {
      console.error('Refresh user error:', e);
      const msg = 'Could not reach the server to check verification status. Please verify your connection and try again.';
      setErrorMessage(msg);
      Alert.alert('Connection Notice', msg);
    } finally {
      setLoading(false);
    }
  };

  const handleInstantVerify = async () => {
    setInstantVerifying(true);
    setErrorMessage(null);
    setStatusMessage(null);
    const controller = new AbortController();
    const timeoutTimer = setTimeout(() => controller.abort(), 15000);
    try {
      const activeToken = token || (await getTokenSafe('userToken'));
      if (!activeToken) {
        const msg = 'Your verification session has expired. Please sign in again to verify your account.';
        setErrorMessage(msg);
        Alert.alert('Session Expired', msg, [
          { text: 'Sign In Again', onPress: async () => { await logout(); router.replace('/(auth)/login' as any); } },
        ]);
        return;
      }

      const response = await fetch(`${LOCAL_API_URL}/api/auth/instant-verify`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({}),
        signal: controller.signal,
      });

      const data = await response.json().catch(() => ({}));

      if (response.status === 401) {
        const msg = data?.error || 'Your session is unauthorized or expired. Please sign in again.';
        setErrorMessage(msg);
        Alert.alert('Session Expired', msg, [
          { text: 'Cancel', style: 'cancel' },
          { text: 'Sign In Again', onPress: async () => { await logout(); router.replace('/(auth)/login' as any); } },
        ]);
        return;
      }

      if (!response.ok || data?.email_verified !== true) {
        const msg = data?.error || `Verification failed (HTTP ${response.status}). Please try again later.`;
        setErrorMessage(msg);
        Alert.alert('Verification Failed', msg);
        return;
      }

      const refreshed = await refreshUser();
      if (refreshed?.email_verified || data.email_verified === true) {
        markEmailVerified();
        router.replace('/app' as any);
      } else {
        setErrorMessage('Could not confirm verified status from server. Please try again.');
      }
    } catch (err: any) {
      const isTimeout = err?.name === 'AbortError' || err?.message?.includes('aborted');
      const msg = isTimeout
        ? 'Verification request timed out while contacting the server. Please try again.'
        : 'Network error while verifying account. Please check your internet connection and try again.';
      setErrorMessage(msg);
      Alert.alert('Connection Error', msg);
    } finally {
      clearTimeout(timeoutTimer);
      setInstantVerifying(false);
    }
  };

  const handleResend = async () => {
    setResending(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const activeToken = token || (await getTokenSafe('userToken'));
      if (!activeToken) {
        const msg = 'Your session has expired. Please sign in again to resend a verification email.';
        setErrorMessage(msg);
        Alert.alert('Session Expired', msg);
        return;
      }

      const response = await fetch(`${LOCAL_API_URL}/api/auth/resend-verification`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${activeToken}`,
        },
        body: JSON.stringify({}),
      });
      const data = await response.json().catch(() => ({}));
      if (response.status === 401) {
        const msg = data.error || 'Session expired. Please sign in again.';
        setErrorMessage(msg);
        Alert.alert('Unauthorized', msg);
        return;
      }
      if (response.ok) {
        if (data.email_verified === true) {
          markEmailVerified();
          await refreshUser();
          Alert.alert(
            'Account Activated',
            data.message || 'Your account is now verified! You have full access.',
            [{ text: 'Enter App', onPress: () => router.replace('/app' as any) }]
          );
        } else {
          const sentMsg = data.message || 'Please check your inbox (and spam folder).';
          setStatusMessage(sentMsg);
          Alert.alert('Verification Link Sent', sentMsg);
        }
      } else {
        const errMsg = data.error || 'Failed to resend verification email. Please try again.';
        setErrorMessage(errMsg);
        Alert.alert('Notice', errMsg);
      }
    } catch {
      const msg = 'Unable to reach the server to resend verification email. Please try again.';
      setErrorMessage(msg);
      Alert.alert('Connection Error', msg);
    } finally {
      setResending(false);
    }
  };

  if (user?.email_verified) {
    return null;
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={styles.content}>
        <View style={styles.iconContainer}>
          <Ionicons name="mail-unread-outline" size={72} color="#10B981" />
        </View>

        <Text style={[styles.title, { color: colors.text }]}>Verify your account</Text>
        <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
          Account created for <Text style={{ fontWeight: 'bold', color: colors.text }}>{user?.email || 'your email'}</Text>.
        </Text>

        {errorMessage && (
          <View style={[styles.noticeCard, { backgroundColor: colors.danger + '15', borderColor: colors.danger + '60' }]}>
            <Ionicons name="alert-circle" size={18} color={colors.danger} />
            <Text style={[styles.noticeText, { color: colors.danger }]}>{errorMessage}</Text>
          </View>
        )}

        {statusMessage && (
          <View style={[styles.noticeCard, { backgroundColor: isDark ? '#10B98114' : '#ECFDF5', borderColor: '#10B981' }]}>
            <Ionicons name="information-circle" size={18} color="#10B981" />
            <Text style={[styles.noticeText, { color: isDark ? '#A7F3D0' : '#065F46' }]}>{statusMessage}</Text>
          </View>
        )}

        {/* Helpful delivery notice banner */}
        <View style={[styles.noticeCard, { backgroundColor: isDark ? '#10B98114' : '#ECFDF5', borderColor: '#10B981' }]}>
          <Ionicons name="sparkles" size={18} color="#10B981" />
          <Text style={[styles.noticeText, { color: isDark ? '#A7F3D0' : '#065F46' }]}>
            Tap the verification link sent to your email, or click <Text style={{ fontWeight: 'bold' }}>&quot;Verify Account &amp; Enter App&quot;</Text> while signed in to confirm with the server.
          </Text>
        </View>

        {/* Primary Action: Instant Verify */}
        <TouchableOpacity 
          style={[styles.instantButton, { backgroundColor: '#10B981' }]} 
          onPress={handleInstantVerify}
          disabled={instantVerifying}
          activeOpacity={0.85}
        >
          {instantVerifying ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="checkmark-circle-outline" size={20} color="#fff" />
              <Text style={styles.buttonText}>Verify Account & Enter App</Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Secondary: Check status after clicking email link */}
        <TouchableOpacity 
          style={[styles.outlineButton, { borderColor: colors.border, backgroundColor: colors.surface }]} 
          onPress={handleRefresh}
          disabled={loading}
          activeOpacity={0.8}
        >
          {loading ? (
            <ActivityIndicator color={colors.text} />
          ) : (
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Ionicons name="refresh-outline" size={18} color={colors.text} />
              <Text style={[styles.outlineButtonText, { color: colors.text }]}>Check Email Link Status</Text>
            </View>
          )}
        </TouchableOpacity>

        {/* Resend email */}
        <TouchableOpacity 
          style={styles.resendBtn} 
          onPress={handleResend}
          disabled={resending}
          activeOpacity={0.7}
        >
          {resending ? (
            <ActivityIndicator size="small" color="#10B981" />
          ) : (
            <Text style={[styles.resendText, { color: '#10B981' }]}>Resend verification email</Text>
          )}
        </TouchableOpacity>
      </View>

      <TouchableOpacity
        style={styles.logoutButton}
        onPress={async () => {
          await logout();
          router.replace('/(auth)/login' as any);
        }}
      >
        <Text style={[styles.logoutText, { color: colors.danger }]}>Sign in with a different account</Text>
      </TouchableOpacity>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: Spacing.xl,
    alignItems: 'center',
    maxWidth: 480,
    width: '100%',
    alignSelf: 'center',
  },
  iconContainer: {
    marginBottom: Spacing.lg,
  },
  title: {
    fontSize: 24,
    fontWeight: FontWeight.bold,
    marginBottom: Spacing.xs,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: FontSize.sm,
    textAlign: 'center',
    lineHeight: 20,
    marginBottom: Spacing.md,
  },
  noticeCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    padding: Spacing.md,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    marginBottom: Spacing.lg,
    width: '100%',
  },
  noticeText: {
    fontSize: FontSize.xs,
    lineHeight: 18,
    flex: 1,
  },
  instantButton: {
    width: '100%',
    height: 52,
    borderRadius: BorderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.sm,
  },
  buttonText: {
    color: '#fff',
    fontSize: FontSize.md,
    fontWeight: FontWeight.semibold,
  },
  outlineButton: {
    width: '100%',
    height: 50,
    borderRadius: BorderRadius.md,
    borderWidth: 1,
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: Spacing.md,
  },
  outlineButtonText: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
  },
  resendBtn: {
    paddingVertical: Spacing.sm,
  },
  resendText: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
    textDecorationLine: 'underline',
  },
  logoutButton: {
    padding: Spacing.lg,
    alignItems: 'center',
  },
  logoutText: {
    fontSize: FontSize.sm,
    fontWeight: FontWeight.semibold,
  },
});
