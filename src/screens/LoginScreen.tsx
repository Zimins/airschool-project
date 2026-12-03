import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Alert,
  StatusBar,
  ActivityIndicator,
  Button,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { RootStackParamList } from '../navigation/AppNavigator';
import { theme } from '../styles/theme';
import { useAuth } from '../context/AuthContext';
import { useAppSettings } from '../context/AppSettingsContext';
import WebButton from '../components/WebButton';
import { Heading, fieldA11yProps, fieldErrorProps } from '../components/a11y';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Login'>;

const LoginScreen = () => {
  const navigation = useNavigation<NavigationProp>();
  const { state, actions } = useAuth();
  const { settings } = useAppSettings();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  // Which field the error message is about, so it is marked invalid for screen readers.
  const [invalidField, setInvalidField] = useState<'email' | 'password' | 'both' | null>(null);
  // Set when sign-in was refused because the address is not confirmed yet.
  const [unconfirmedEmail, setUnconfirmedEmail] = useState<string | null>(null);
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent'>('idle');

  // Handle authentication state changes
  React.useEffect(() => {
    if (state.isAuthenticated && !state.isLoading) {
      const homeRoute = state.session?.role === 'admin' ? 'Admin' : 'Home';
      navigation.navigate(homeRoute as never);
    }
  }, [state.isAuthenticated, state.isLoading, state.session?.role, navigation]);

  // Use auth error from context
  React.useEffect(() => {
    if (state.error) {
      setErrorMessage(state.error);
    }
  }, [state.error]);

  const handleLogin = async () => {
    console.log('🔴 Login button pressed!');
    console.log('Email:', email);
    console.log('Password:', password ? '***' : '(empty)');

    // Clear previous error
    setErrorMessage('');
    setInvalidField(null);
    setUnconfirmedEmail(null);
    setResendState('idle');

    if (!email.trim()) {
      console.log('❌ Email is empty');
      setErrorMessage('Please enter your email');
      setInvalidField('email');
      return;
    }
    if (!password.trim()) {
      console.log('❌ Password is empty');
      setErrorMessage('Please enter your password');
      setInvalidField('password');
      return;
    }

    console.log('✅ Starting login process...');
    setLoading(true);
    setErrorMessage('');

    try {
      console.log('📡 Calling login...');
      await actions.login({ email: email.trim(), password });
      console.log('✅ Login successful!');
      // Navigation will be handled by auth state change in useEffect
      const homeRoute = state.session?.role === 'admin' ? 'Admin' : 'Home';
      navigation.navigate(homeRoute as never);
    } catch (error: any) {
      console.error('❌ Login failed:', error.message);
      const errorMsg = error.message || 'Invalid email or password';
      setErrorMessage(errorMsg);
      setInvalidField(error?.name === 'EmailNotConfirmedError' ? null : 'both');
      if (error?.name === 'EmailNotConfirmedError') {
        setUnconfirmedEmail(error.email || email.trim());
      }
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!unconfirmedEmail) return;
    setResendState('sending');
    try {
      await actions.resendVerificationEmail(unconfirmedEmail, '/login');
      setResendState('sent');
      setErrorMessage(`We sent a new verification link to ${unconfirmedEmail}. Open it, then sign in.`);
    } catch (error: any) {
      setResendState('idle');
      setErrorMessage(error?.message || 'We could not send the verification email. Please try again later.');
    }
  };

  return (
    <KeyboardAvoidingView role="main" style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Back Button */}
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>

        <View style={styles.header}>
          <Heading level={1} style={styles.title}>Welcome!</Heading>
          <Text style={styles.subtitle}>Sign in with your {settings.app_name} account</Text>
        </View>

        <View style={styles.form}>
          <View style={styles.inputContainer}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={styles.input}
              placeholder="Email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholderTextColor={theme.colors.textSecondary}
              autoComplete="email"
              {...fieldA11yProps('Email', {
                errorId: 'login-error',
                invalid: invalidField === 'email' || invalidField === 'both',
                required: true,
              })}
              testID="email-input"
            />
          </View>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordContainer}>
              <TextInput
                style={[styles.input, styles.passwordInput]}
                placeholder="Password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                placeholderTextColor={theme.colors.textSecondary}
                onSubmitEditing={handleLogin}
                returnKeyType="go"
                autoComplete="current-password"
                {...fieldA11yProps('Password', {
                  errorId: 'login-error',
                  invalid: invalidField === 'password' || invalidField === 'both',
                  required: true,
                })}
                testID="password-input"
              />
              <TouchableOpacity
                style={styles.eyeButton}
                onPress={() => setShowPassword(!showPassword)}
                accessibilityRole="button"
                accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
              >
                <Text aria-hidden style={styles.eyeIcon}>{showPassword ? '👁' : '👁‍🗨'}</Text>
              </TouchableOpacity>
            </View>
          </View>

          <TouchableOpacity
            style={styles.forgotPassword}
            onPress={() => navigation.navigate('ForgotPassword')}
            accessibilityRole="link"
          >
            <Text style={styles.forgotPasswordText}>Forgot your password?</Text>
          </TouchableOpacity>

          {errorMessage ? (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText} {...fieldErrorProps('login-error')}>
                {errorMessage}
              </Text>
              {unconfirmedEmail && resendState !== 'sent' ? (
                <TouchableOpacity
                  style={styles.resendButton}
                  onPress={handleResendVerification}
                  disabled={resendState === 'sending'}
                  accessibilityRole="button"
                  testID="resend-verification-button"
                >
                  <Text style={styles.forgotPasswordText}>
                    {resendState === 'sending' ? 'Sending…' : 'Resend verification email'}
                  </Text>
                </TouchableOpacity>
              ) : null}
            </View>
          ) : null}

          <Pressable
            style={[styles.loginButton, (loading || state.isLoading) && styles.loginButtonDisabled]}
            onPress={handleLogin}
            disabled={loading || state.isLoading}
            accessibilityRole="button"
            aria-busy={loading || state.isLoading}
            testID="login-button"
          >
            {loading || state.isLoading ? (
              <View style={styles.loadingContainer} testID="loading-indicator">
                <ActivityIndicator color="white" accessibilityLabel="Signing in" />
                <Text style={[styles.loginButtonText, { marginLeft: 8 }]}>Signing in...</Text>
              </View>
            ) : (
              <Text style={styles.loginButtonText}>Login</Text>
            )}
          </Pressable>

          <View style={styles.signupContainer}>
            <Text style={styles.signupText}>Don't have an account? </Text>
            <TouchableOpacity onPress={() => navigation.navigate('Signup')} accessibilityRole="link">
              <Text style={styles.signupLink}>Sign Up</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.surface,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: theme.spacing.lg,
    paddingTop: Platform.OS === 'ios' ? 60 : StatusBar.currentHeight ? StatusBar.currentHeight + 20 : 40,
    paddingBottom: theme.spacing.xl,
  },
  backButton: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 50 : StatusBar.currentHeight ? StatusBar.currentHeight + 10 : 30,
    left: theme.spacing.md,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: theme.colors.background,
    justifyContent: 'center',
    alignItems: 'center',
    ...theme.shadow.sm,
    zIndex: 10,
  },
  header: {
    alignItems: 'center',
    marginBottom: theme.spacing.xxl,
    marginTop: theme.spacing.xl,
  },
  title: {
    fontSize: theme.fontSize.xxxl,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  subtitle: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
  },
  form: {
    flex: 1,
  },
  inputContainer: {
    marginBottom: theme.spacing.lg,
  },
  label: {
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
    fontWeight: '600',
  },
  input: {
    borderWidth: 1,
    borderColor: theme.colors.inputBorder,
    borderRadius: theme.borderRadius.md,
    padding: theme.spacing.md,
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
  },
  passwordContainer: {
    position: 'relative',
  },
  passwordInput: {
    paddingRight: 50,
  },
  eyeButton: {
    position: 'absolute',
    right: theme.spacing.md,
    top: '50%',
    transform: [{ translateY: -12 }],
  },
  eyeIcon: {
    fontSize: 24,
  },
  forgotPassword: {
    alignSelf: 'flex-end',
    marginBottom: theme.spacing.lg,
  },
  forgotPasswordText: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.sm,
  },
  loginButton: {
    backgroundColor: theme.colors.primary,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
    justifyContent: 'center',
    minHeight: 48,
    ...(Platform.OS === 'web' &&
      ({
        cursor: 'pointer',
        userSelect: 'none',
      } as any)),
  },
  loginButtonDisabled: {
    opacity: 0.6,
  },
  loginButtonPressed: {
    opacity: 0.8,
  },
  loginButtonText: {
    color: 'white',
    fontSize: theme.fontSize.base,
    fontWeight: 'bold',
  },
  loginButtonContainer: {
    marginBottom: theme.spacing.lg,
  },
  errorContainer: {
    backgroundColor: '#ffebee',
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.sm,
    marginBottom: theme.spacing.md,
  },
  errorText: {
    color: '#c62828',
    fontSize: theme.fontSize.sm,
    textAlign: 'center',
  },
  resendButton: {
    alignSelf: 'center',
    marginTop: theme.spacing.sm,
    paddingVertical: theme.spacing.xs,
  },
  signupContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: theme.spacing.xl,
  },
  signupText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.base,
  },
  signupLink: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.base,
    fontWeight: '600',
  },
  loadingContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
});

export default LoginScreen;
