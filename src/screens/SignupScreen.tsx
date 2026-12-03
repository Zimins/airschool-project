import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  ActivityIndicator,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { RootStackParamList } from '../navigation/AppNavigator';
import { openLegalDocument } from '../navigation/openLegalDocument';
import { theme } from '../styles/theme';
import { useAuth } from '../context/AuthContext';
import { useAppSettings } from '../context/AppSettingsContext';
import { UserModel } from '../models/User';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Signup'>;

const SignupScreen = () => {
  const navigation = useNavigation<NavigationProp>();
  const { state, actions } = useAuth();
  const { settings } = useAppSettings();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [name, setName] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [agreeToTerms, setAgreeToTerms] = useState(false);
  const [loading, setLoading] = useState(false);
  // Set after sign-up when the address must be confirmed before signing in.
  const [pendingConfirmationEmail, setPendingConfirmationEmail] = useState<string | null>(null);
  const [resendState, setResendState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [resendError, setResendError] = useState('');
  const [errors, setErrors] = useState({
    email: '',
    password: '',
    confirmPassword: '',
    general: '',
  });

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
      setErrors(prev => ({ ...prev, general: state.error! }));
    }
  }, [state.error]);

  const clearErrors = () => {
    setErrors({
      email: '',
      password: '',
      confirmPassword: '',
      general: '',
    });
    actions.clearError();
  };

  const validateForm = (): boolean => {
    clearErrors();
    let isValid = true;
    const newErrors = {
      email: '',
      password: '',
      confirmPassword: '',
      general: '',
    };

    // Validate email
    try {
      UserModel.validateEmail(email);
    } catch (error) {
      newErrors.email = error instanceof Error ? error.message : 'Invalid email';
      isValid = false;
    }

    // Validate password
    try {
      UserModel.validatePassword(password);
    } catch (error) {
      newErrors.password = error instanceof Error ? error.message : 'Invalid password';
      isValid = false;
    }

    // Validate password confirmation
    if (password !== confirmPassword) {
      newErrors.confirmPassword = 'Passwords do not match';
      isValid = false;
    }

    if (!confirmPassword) {
      newErrors.confirmPassword = 'Please confirm your password';
      isValid = false;
    }

    setErrors(newErrors);
    return isValid;
  };

  const handleSignup = async () => {
    if (loading || state.isLoading) return;

    if (!validateForm()) {
      return;
    }

    setLoading(true);

    try {
      const result = await actions.register({
        email: email.trim(),
        password,
        nickname: name.trim() || undefined, // Use name as nickname if provided
        role: 'user', // New users are regular users by default
      });
      if (result.needsEmailConfirmation) {
        setPendingConfirmationEmail(email.trim());
      }
      // Otherwise navigation is handled in the useEffect above
    } catch (error) {
      console.error('Signup error:', error);
      const errorMessage = error instanceof Error ? error.message : 'Signup failed';
      setErrors(prev => ({ ...prev, general: errorMessage }));
    } finally {
      setLoading(false);
    }
  };

  const handleResendConfirmation = async () => {
    if (!pendingConfirmationEmail) return;
    setResendState('sending');
    setResendError('');
    try {
      await actions.resendVerificationEmail(pendingConfirmationEmail, '/');
      setResendState('sent');
    } catch (error) {
      setResendState('idle');
      setResendError(error instanceof Error ? error.message : 'We could not send the verification email. Please try again later.');
    }
  };

  if (pendingConfirmationEmail) {
    return (
      <View style={[styles.container, styles.confirmContainer]} testID="signup-check-email">
        <View style={styles.confirmCard}>
          <Ionicons name="mail-unread-outline" size={56} color={theme.colors.primary} />
          <Text style={styles.confirmTitle} accessibilityRole="header">Check your email</Text>
          <Text style={styles.confirmText}>
            We sent a verification link to <Text style={styles.confirmEmail}>{pendingConfirmationEmail}</Text>. Open
            the link to verify your email address and finish creating your account. A verified email address is
            required to sign in and to write reviews.
          </Text>
          {resendState === 'sent' ? (
            <Text style={styles.confirmNote} accessibilityLiveRegion="polite">We sent a new link. Check your inbox and spam folder.</Text>
          ) : null}
          {resendError ? (
            <Text style={styles.fieldErrorText} accessibilityRole="alert">{resendError}</Text>
          ) : null}
          <TouchableOpacity
            style={[styles.signupButton, styles.confirmButton]}
            onPress={() => navigation.navigate('Login')}
            accessibilityRole="button"
          >
            <Text style={styles.signupButtonText}>Go to Login</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={styles.confirmLink}
            onPress={handleResendConfirmation}
            disabled={resendState !== 'idle'}
            accessibilityRole="button"
            testID="signup-resend-button"
          >
            <Text style={styles.confirmLinkText}>
              {resendState === 'sending' ? 'Sending…' : resendState === 'sent' ? 'Email sent' : 'Resend verification email'}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <KeyboardAvoidingView style={styles.container} behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
      >
        {/* Back Button */}
        <TouchableOpacity style={styles.backButton} onPress={() => navigation.goBack()}>
          <Ionicons name="arrow-back" size={24} color={theme.colors.text} />
        </TouchableOpacity>

        <View style={styles.header}>
          <Text style={styles.title}>Sign Up</Text>
          <Text style={styles.subtitle}>Preflight your career with {settings.app_name}</Text>
        </View>

        <View style={styles.form}>
          <View style={styles.inputContainer}>
            <Text style={styles.label}>Name</Text>
            <TextInput
              style={styles.input}
              placeholder="Enter your name"
              value={name}
              onChangeText={setName}
              placeholderTextColor={theme.colors.textSecondary}
              testID="name-input"
            />
          </View>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>Email</Text>
            <TextInput
              style={[styles.input, errors.email && styles.inputError]}
              placeholder="Enter your email"
              value={email}
              onChangeText={setEmail}
              keyboardType="email-address"
              autoCapitalize="none"
              placeholderTextColor={theme.colors.textSecondary}
              testID="email-input"
            />
            {errors.email ? <Text style={styles.fieldErrorText}>{errors.email}</Text> : null}
          </View>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>Password</Text>
            <View style={styles.passwordContainer}>
              <TextInput
                style={[styles.input, styles.passwordInput, errors.password && styles.inputError]}
                placeholder="Enter your password"
                value={password}
                onChangeText={setPassword}
                secureTextEntry={!showPassword}
                placeholderTextColor={theme.colors.textSecondary}
                testID="password-input"
              />
              <TouchableOpacity style={styles.eyeButton} onPress={() => setShowPassword(!showPassword)}>
                <Text style={styles.eyeIcon}>{showPassword ? '👁' : '👁‍🗨'}</Text>
              </TouchableOpacity>
            </View>
            {errors.password ? <Text style={styles.fieldErrorText}>{errors.password}</Text> : null}
          </View>

          <View style={styles.inputContainer}>
            <Text style={styles.label}>Confirm Password</Text>
            <View style={styles.passwordContainer}>
              <TextInput
                style={[styles.input, styles.passwordInput, errors.confirmPassword && styles.inputError]}
                placeholder="Re-enter your password"
                value={confirmPassword}
                onChangeText={setConfirmPassword}
                secureTextEntry={!showConfirmPassword}
                placeholderTextColor={theme.colors.textSecondary}
                testID="confirm-password-input"
              />
              <TouchableOpacity style={styles.eyeButton} onPress={() => setShowConfirmPassword(!showConfirmPassword)}>
                <Text style={styles.eyeIcon}>{showConfirmPassword ? '👁' : '👁‍🗨'}</Text>
              </TouchableOpacity>
            </View>
            {errors.confirmPassword ? <Text style={styles.fieldErrorText}>{errors.confirmPassword}</Text> : null}
          </View>

          <View style={styles.termsContainer}>
            <TouchableOpacity
              onPress={() => setAgreeToTerms(!agreeToTerms)}
              accessibilityRole="checkbox"
              accessibilityState={{ checked: agreeToTerms }}
              accessibilityLabel="I agree to the Terms of Service, Privacy Policy and Community Guidelines"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            >
              <View style={styles.checkbox}>{agreeToTerms && <Text style={styles.checkmark}>✓</Text>}</View>
            </TouchableOpacity>
            <Text style={styles.termsText}>
              I agree to the{' '}
              <Text
                style={styles.termsLink}
                accessibilityRole="link"
                onPress={() => openLegalDocument(navigation, 'terms')}
              >
                Terms of Service
              </Text>
              ,{' '}
              <Text
                style={styles.termsLink}
                accessibilityRole="link"
                onPress={() => openLegalDocument(navigation, 'privacy')}
              >
                Privacy Policy
              </Text>
              {' '}and{' '}
              <Text
                style={styles.termsLink}
                accessibilityRole="link"
                onPress={() => openLegalDocument(navigation, 'community-guidelines')}
              >
                Community Guidelines
              </Text>
            </Text>
          </View>

          {errors.general ? (
            <View style={styles.errorContainer}>
              <Text style={styles.errorText}>{errors.general}</Text>
            </View>
          ) : null}

          <TouchableOpacity
            style={[styles.signupButton, (loading || !agreeToTerms) && styles.signupButtonDisabled]}
            onPress={handleSignup}
            disabled={loading || !agreeToTerms}
            testID="signup-button"
          >
            {loading ? <ActivityIndicator color="white" /> : <Text style={styles.signupButtonText}>Sign Up</Text>}
          </TouchableOpacity>

          <View style={styles.loginContainer}>
            <Text style={styles.loginText}>Already have an account? </Text>
            <TouchableOpacity onPress={() => navigation.navigate('Login')}>
              <Text style={styles.loginLink}>Sign In</Text>
            </TouchableOpacity>
          </View>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  confirmContainer: {
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.lg,
  },
  confirmCard: {
    width: '100%',
    maxWidth: 440,
    alignItems: 'center',
  },
  confirmTitle: {
    fontSize: theme.fontSize.xxl,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.md,
  },
  confirmText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 22,
    marginBottom: theme.spacing.lg,
  },
  confirmEmail: {
    color: theme.colors.text,
    fontWeight: '600',
  },
  confirmNote: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.success,
    marginBottom: theme.spacing.md,
    textAlign: 'center',
  },
  confirmButton: {
    alignSelf: 'stretch',
  },
  confirmLink: {
    marginTop: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
  },
  confirmLinkText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.primary,
    fontWeight: '600',
  },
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
    textAlign: 'center',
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
    borderColor: theme.colors.border,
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
  termsContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderWidth: 2,
    borderColor: theme.colors.primary,
    borderRadius: theme.borderRadius.sm,
    marginRight: theme.spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkmark: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.base,
    fontWeight: 'bold',
  },
  termsText: {
    flex: 1,
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
  },
  termsLink: {
    color: theme.colors.primary,
    textDecorationLine: 'underline',
  },
  signupButton: {
    backgroundColor: theme.colors.primary,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  signupButtonDisabled: {
    opacity: 0.6,
  },
  signupButtonText: {
    color: 'white',
    fontSize: theme.fontSize.base,
    fontWeight: 'bold',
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
  loginContainer: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
  },
  loginText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.base,
  },
  loginLink: {
    color: theme.colors.primary,
    fontSize: theme.fontSize.base,
    fontWeight: '600',
  },
  inputError: {
    borderColor: '#c62828',
    borderWidth: 2,
  },
  fieldErrorText: {
    color: '#c62828',
    fontSize: theme.fontSize.sm,
    marginTop: theme.spacing.xs,
  },
});

export default SignupScreen;
