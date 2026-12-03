import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  Image,
  TouchableOpacity,
  Pressable,
  FlatList,
  Dimensions,
  Platform,
  StatusBar,
  ActivityIndicator,
  Modal,
  Alert,
} from 'react-native';
import { useRoute, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp, NativeStackScreenProps } from '@react-navigation/native-stack';
import { Ionicons } from '@expo/vector-icons';
import { RootStackParamList } from '../navigation/AppNavigator';
import { mockReviews, getRatingDistribution } from '../data/mockData';
import { theme } from '../styles/theme';
import ReviewCard from '../components/ReviewCard';
import ReviewModal from '../components/ReviewModal';
import EmailVerificationModal from '../components/EmailVerificationModal';
import RequestInfoModal from '../components/RequestInfoModal';
import { FlightSchoolService, ReviewSubmitError } from '../services/FlightSchoolService';
import { FlightSchool, Review } from '../types/flightSchool';
import { useAuth } from '../context/AuthContext';
import { Heading, VisuallyHidden, activateOnSpace, dialogProps } from '../components/a11y';

type Props = NativeStackScreenProps<RootStackParamList, 'FlightSchoolDetail'>;

const { width: screenWidth } = Dimensions.get('window');

const FlightSchoolDetailScreen = () => {
  const route = useRoute<Props['route']>();
  const navigation = useNavigation<Props['navigation']>();
  const { schoolId } = route.params;
  const { state: authState, actions: authActions } = useAuth();
  const isAdmin = authState.session?.role === 'admin';

  const [school, setSchool] = useState<FlightSchool | null>(null);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('programs');
  const [reviewModalVisible, setReviewModalVisible] = useState(false);
  const [verifyEmailVisible, setVerifyEmailVisible] = useState(false);
  const [loginRequiredModalVisible, setLoginRequiredModalVisible] = useState(false);
  const [loginRequiredAction, setLoginRequiredAction] = useState<'review' | 'inquiry'>('review');
  const [requestInfoVisible, setRequestInfoVisible] = useState(false);
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);
  const [flightSchoolService] = useState(() => new FlightSchoolService());

  useEffect(() => {
    loadSchoolData();
  }, [schoolId]);

  // Page title: "<school name> | Preflightnet".
  useEffect(() => {
    if (school?.name) navigation.setOptions({ title: school.name });
  }, [navigation, school?.name]);

  const loadSchoolData = async () => {
    console.log('🔄 Loading school data for ID:', schoolId);
    setIsLoading(true);
    setError(null);

    try {
      const schoolData = await flightSchoolService.getFlightSchoolById(schoolId);

      if (!schoolData) {
        setError('School not found');
        setSchool(null);
      } else {
        console.log('✅ School data loaded:', schoolData.name);
        setSchool(schoolData);

        // Try to load reviews from Supabase
        try {
          const reviewsData = await flightSchoolService.getReviewsForSchool(schoolId);
          setReviews(reviewsData);
          console.log(`✅ Loaded ${reviewsData.length} reviews`);
        } catch (reviewError) {
          console.warn('⚠️ Could not load reviews, using mock data:', reviewError);
          // Fallback to mock reviews if Supabase reviews fail
          const mockReviewsData = mockReviews.filter(r => r.schoolId === schoolId);
          setReviews(mockReviewsData);
        }
      }
    } catch (err) {
      console.error('❌ Error loading school data:', err);
      setError('Failed to load school information');
      setSchool(null);
    } finally {
      setIsLoading(false);
    }
  };

  const ratingDistribution = school ? getRatingDistribution(schoolId) : { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };

  // Reviews need a signed-in member with a verified e-mail address (the
  // reviews INSERT policy, migration 060, enforces the same on the server).
  // The cached session can be out of date either way (link opened on another
  // device, confirmation reset), so ask the server each time.
  const handleWriteReviewClick = async () => {
    if (!authState.isAuthenticated) {
      setLoginRequiredAction('review');
      setLoginRequiredModalVisible(true);
      return;
    }
    const verified = await authActions.refreshEmailVerification();
    if (verified) {
      setReviewModalVisible(true);
    } else {
      setVerifyEmailVisible(true);
    }
  };

  const handleCheckEmailVerified = async (): Promise<boolean> => {
    const verified = await authActions.refreshEmailVerification();
    if (verified) {
      setVerifyEmailVisible(false);
      setReviewModalVisible(true);
    }
    return verified;
  };

  const handleResendVerification = () =>
    authActions.resendVerificationEmail(
      authState.user?.email || '',
      `/school/${encodeURIComponent(schoolId)}`,
    );

  // Guests are asked to sign in (the button doubles as a signup driver);
  // signed-in users get the school's real contact channels.
  const handleRequestInfo = () => {
    if (!authState.isAuthenticated) {
      setLoginRequiredAction('inquiry');
      setLoginRequiredModalVisible(true);
    } else {
      setRequestInfoVisible(true);
    }
  };

  // Re-fetch the school (for updated rating/review_count) and its reviews
  // without flashing the full-screen loader.
  const reloadReviews = async () => {
    try {
      const [schoolData, reviewsData] = await Promise.all([
        flightSchoolService.getFlightSchoolById(schoolId),
        flightSchoolService.getReviewsForSchool(schoolId),
      ]);
      if (schoolData) setSchool(schoolData);
      setReviews(reviewsData);
    } catch (err) {
      console.warn('⚠️ Could not reload reviews:', err);
    }
  };

  const handleSubmitReview = async ({
    rating,
    title,
    content,
  }: {
    rating: number;
    title: string;
    content: string;
  }) => {
    if (!authState.user) {
      throw new Error('You must be logged in to submit a review.');
    }
    const displayName =
      authState.user.nickname || authState.user.email?.split('@')[0] || 'Anonymous';
    try {
      await flightSchoolService.addReview(schoolId, authState.user.id, displayName, rating, title, content);
    } catch (error) {
      if (error instanceof ReviewSubmitError && error.code === 'email_not_verified') {
        // The app thought the address was verified but the server disagrees.
        await authActions.refreshEmailVerification();
      }
      throw error;
    }
    await reloadReviews();
  };

  const handleToggleVerify = async (review: Review, nextVerified: boolean) => {
    setVerifyingId(review.id);
    // Optimistic update for snappy admin UX.
    setReviews(prev =>
      prev.map(r => (r.id === review.id ? { ...r, verified: nextVerified } : r)),
    );
    const ok = await flightSchoolService.setReviewVerified(review.id, nextVerified);
    if (!ok) {
      // Revert on failure.
      setReviews(prev =>
        prev.map(r => (r.id === review.id ? { ...r, verified: !nextVerified } : r)),
      );
      if (Platform.OS === 'web') {
        window.alert('Failed to update verification. Please try again.');
      } else {
        Alert.alert('Error', 'Failed to update verification. Please try again.');
      }
    }
    setVerifyingId(null);
  };

  if (isLoading) {
    return (
      <View style={styles.loadingContainer} role="main" aria-busy>
        <ActivityIndicator size="large" color={theme.colors.primary} accessibilityLabel="Loading" />
        <Text style={styles.loadingText} role="status">Loading school details...</Text>
      </View>
    );
  }

  if (error || !school) {
    return (
      <View style={styles.errorContainer} role="main">
        <Ionicons name="warning-outline" size={48} color={theme.colors.error} />
        <Heading level={1} style={styles.errorText}>{error || 'School not found'}</Heading>
        <TouchableOpacity
          style={styles.retryButton}
          onPress={() => navigation.goBack()}
          accessibilityRole="button"
        >
          <Ionicons name="arrow-back" size={20} color="white" />
          <Text style={styles.retryButtonText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const renderStars = (rating: number) => {
    const stars = [];
    const fullStars = Math.floor(rating);
    const hasHalfStar = rating % 1 >= 0.5;

    for (let i = 0; i < 5; i++) {
      if (i < fullStars) {
        stars.push('★');
      } else if (i === fullStars && hasHalfStar) {
        stars.push('★');
      } else {
        stars.push('☆');
      }
    }
    return stars.join('');
  };

  const renderTabContent = () => {
    switch (activeTab) {
      
      case 'programs':
        return (
          <View style={styles.tabContent}>
            <Heading level={2} style={styles.sectionTitle}>Available Programs</Heading>
            {school.programs.length > 0 ? (
              school.programs.map((program) => (
                <View key={program.id} style={styles.programCard}>
                  <Heading level={3} style={styles.programName}>{program.name}</Heading>
                  <Text style={styles.programDuration}>Duration: {program.duration}</Text>
                  <Text style={styles.programDescription}>{program.description}</Text>
                </View>
              ))
            ) : (
              <View style={styles.emptyState}>
                <Ionicons name="school-outline" size={40} color={theme.colors.textSecondary} />
                <Text style={styles.emptyStateText}>No programs listed yet</Text>
                <Text style={styles.emptyStateSubtext}>
                  This school hasn't published its training programs. Tap "Request more information" below to ask directly.
                </Text>
              </View>
            )}
          </View>
        );
      
      case 'facilities':
        return (
          <View style={styles.tabContent}>
            <Heading level={2} style={styles.sectionTitle}>Facility Gallery</Heading>
            {school.gallery.length > 0 ? (
              <FlatList
                horizontal
                data={school.gallery}
                keyExtractor={(_, index) => index.toString()}
                renderItem={({ item, index }) => (
                  <Image
                    source={{ uri: item }}
                    style={styles.galleryImage}
                    accessibilityLabel={`Facility photo ${index + 1} of ${school.gallery.length}`}
                  />
                )}
                showsHorizontalScrollIndicator={false}
              />
            ) : (
              <View style={styles.emptyState}>
                <Ionicons name="images-outline" size={40} color={theme.colors.textSecondary} />
                <Text style={styles.emptyStateText}>No photos available</Text>
                <Text style={styles.emptyStateSubtext}>
                  This school hasn't added facility photos yet.
                </Text>
              </View>
            )}
          </View>
        );
      
      case 'location':
        return (
          <View style={styles.tabContent}>
            <Heading level={2} style={styles.sectionTitle}>Location Information</Heading>
            <View style={styles.contactInfo}>
              <Text style={styles.contactLabel}>Address:</Text>
              <Text style={[styles.contactValue, !school.contact.address?.trim() && styles.contactValueMuted]}>
                {school.contact.address?.trim() || 'Not provided'}
              </Text>

              <Text style={styles.contactLabel}>Phone:</Text>
              <Text style={[styles.contactValue, !school.contact.phone?.trim() && styles.contactValueMuted]}>
                {school.contact.phone?.trim() || 'Not provided'}
              </Text>

              <Text style={styles.contactLabel}>Email:</Text>
              <Text style={[styles.contactValue, !school.contact.email?.trim() && styles.contactValueMuted]}>
                {school.contact.email?.trim() || 'Not provided'}
              </Text>

              <Text style={styles.contactLabel}>Website:</Text>
              <Text style={[styles.contactValue, !school.contact.website?.trim() && styles.contactValueMuted]}>
                {school.contact.website?.trim() || 'Not provided'}
              </Text>
            </View>

            <View style={styles.mapPlaceholder}>
              <Ionicons name="map-outline" size={28} color={theme.colors.textSecondary} />
              <Text style={styles.mapPlaceholderText}>Map view coming soon</Text>
            </View>
          </View>
        );
      
      case 'reviews':
        return (
          <View style={styles.tabContent}>
            <View style={styles.reviewHeader}>
              <Heading level={2} style={styles.sectionTitle}>Reviews</Heading>
              <TouchableOpacity
                style={styles.writeReviewButton}
                onPress={handleWriteReviewClick}
                accessibilityRole="button"
              >
                <Text style={styles.writeReviewButtonText}>Write Review</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.ratingOverview}>
              <View style={styles.ratingLeft}>
                <VisuallyHidden>Average rating</VisuallyHidden>
                <Text style={styles.ratingNumber}>{school.rating}</Text>
                <VisuallyHidden>out of 5</VisuallyHidden>
                <Text style={styles.ratingStars} aria-hidden>{renderStars(school.rating)}</Text>
                <Text style={styles.totalReviews}>{school.reviewCount} reviews</Text>
              </View>
              
              <View style={styles.ratingDistribution}>
                {[5, 4, 3, 2, 1].map((star) => (
                  <View
                    key={star}
                    style={styles.ratingBar}
                    role="img"
                    accessibilityLabel={`${star} ${star === 1 ? 'star' : 'stars'}: ${ratingDistribution[star as keyof typeof ratingDistribution]} reviews`}
                  >
                    <Text style={styles.ratingBarLabel}>{star}</Text>
                    <View style={styles.ratingBarContainer}>
                      <View
                        style={[
                          styles.ratingBarFill,
                          {
                            width: `${(ratingDistribution[star as keyof typeof ratingDistribution] / reviews.length) * 100}%`,
                          },
                        ]}
                      />
                    </View>
                    <Text style={styles.ratingBarCount}>
                      {ratingDistribution[star as keyof typeof ratingDistribution]}
                    </Text>
                  </View>
                ))}
              </View>
            </View>
            
            {reviews.map((review) => (
              <ReviewCard
                key={review.id}
                review={review}
                isAdmin={isAdmin}
                onToggleVerify={handleToggleVerify}
                verifying={verifyingId === review.id}
              />
            ))}
          </View>
        );
      
      default:
        return null;
    }
  };

  return (
    <View style={styles.screen} role="main">
    <ScrollView
      style={styles.container}
      // Room below the content for the floating button, so nothing stays hidden under it (e.g. at 200% zoom).
      contentContainerStyle={styles.containerContent}
      showsVerticalScrollIndicator={false}
    >
      {/* Hero Section */}
      <View style={styles.heroSection}>
        {school.image ? (
          <Image source={{ uri: school.image }} style={styles.heroImage} accessibilityLabel={`Photo of ${school.name}`} />
        ) : (
          <View style={[styles.heroImage, styles.heroImagePlaceholder]}>
            <Ionicons name="airplane-outline" size={56} color="rgba(255,255,255,0.85)" />
          </View>
        )}
        <View style={styles.heroOverlay}>
          <Heading level={1} style={styles.schoolName}>{school.name}</Heading>
          <View style={styles.heroInfo}>
            <View role="img" accessibilityLabel={`Rated ${school.rating} out of 5`}>
              <Text style={styles.heroRating} aria-hidden>
                {renderStars(school.rating)} {school.rating}
              </Text>
            </View>
            <Text style={styles.heroLocation}>{school.location}</Text>
          </View>
        </View>
        
        {/* Back Button */}
        <TouchableOpacity
          style={styles.backButton}
          onPress={() => {
            if (navigation.canGoBack()) {
              navigation.goBack();
            } else {
              navigation.navigate('Home' as never);
            }
          }}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={24} color="white" />
        </TouchableOpacity>
      </View>

      {/* Tabs */}
      <View style={styles.tabContainer}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          role="tablist"
          accessibilityLabel="School information"
          // Room for the keyboard focus ring, which the scroll view would clip.
          contentContainerStyle={styles.tabList}
        >
          {[
            { id: 'programs', label: 'Programs' },
            { id: 'facilities', label: 'Facilities' },
            { id: 'location', label: 'Location' },
            { id: 'reviews', label: 'Reviews' },
          ].map((tab) => (
            <Pressable
              key={tab.id}
              nativeID={`school-tab-${tab.id}`}
              style={({ pressed }) => [styles.tab, activeTab === tab.id && styles.activeTab, pressed && styles.pressed]}
              onPress={() => setActiveTab(tab.id)}
              role="tab"
              aria-selected={activeTab === tab.id}
              {...activateOnSpace(() => setActiveTab(tab.id))}
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === tab.id && styles.activeTabText,
                ]}
              >
                {tab.label}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      </View>

      {/* Tab Content */}
      <View role="tabpanel" aria-labelledby={`school-tab-${activeTab}`}>
        {renderTabContent()}
      </View>
    </ScrollView>

      {/* Request more information — contact sheet for members, login prompt for guests */}
      <TouchableOpacity
        style={styles.requestInfoButton}
        onPress={handleRequestInfo}
        activeOpacity={0.9}
        accessibilityRole="button"
        accessibilityLabel="Request more information"
      >
        <Ionicons name="information-circle-outline" size={20} color="white" />
        <Text style={styles.requestInfoButtonText}>Request more information</Text>
      </TouchableOpacity>

      {/* Review Modal */}
      <ReviewModal
        visible={reviewModalVisible}
        onClose={() => setReviewModalVisible(false)}
        schoolId={schoolId}
        schoolName={school.name}
        onSubmit={handleSubmitReview}
      />

      <EmailVerificationModal
        visible={verifyEmailVisible}
        email={authState.user?.email || ''}
        onClose={() => setVerifyEmailVisible(false)}
        onResend={handleResendVerification}
        onCheckAgain={handleCheckEmailVerified}
      />

      <RequestInfoModal
        visible={requestInfoVisible}
        onClose={() => setRequestInfoVisible(false)}
        schoolName={school.name}
        contact={{
          phone: school.contact.phone,
          email: school.contact.email,
          website: school.contact.website,
        }}
        requester={{ name: authState.user?.nickname, email: authState.user?.email }}
      />

      {/* Login Required Modal */}
      <Modal
        visible={loginRequiredModalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setLoginRequiredModalVisible(false)}
        {...dialogProps({ labelledBy: 'school-login-required-title' })}
      >
        <View style={styles.loginModalOverlay}>
          <View style={styles.loginModalContainer}>
            <Ionicons name="lock-closed-outline" size={48} color={theme.colors.primary} />
            <Heading level={2} nativeID="school-login-required-title" style={styles.loginModalTitle}>
              Login Required
            </Heading>
            <Text style={styles.loginModalMessage}>
              {loginRequiredAction === 'review'
                ? 'You need to be logged in to write a review.'
                : 'You need to be logged in to request information from this school.'}
            </Text>
            <View style={styles.loginModalButtons}>
              <TouchableOpacity
                style={[styles.loginModalButton, styles.loginModalCancelButton]}
                onPress={() => setLoginRequiredModalVisible(false)}
                accessibilityRole="button"
              >
                <Text style={styles.loginModalCancelText}>Cancel</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.loginModalButton, styles.loginModalLoginButton]}
                onPress={() => {
                  setLoginRequiredModalVisible(false);
                  navigation.navigate('Login' as never);
                }}
                accessibilityRole="button"
              >
                <Text style={styles.loginModalLoginText}>Login</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  containerContent: {
    paddingBottom: 96,
  },
  requestInfoButton: {
    position: 'absolute',
    left: theme.spacing.lg,
    right: theme.spacing.lg,
    bottom: theme.spacing.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: theme.spacing.sm,
    backgroundColor: theme.colors.primary,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.full,
    ...theme.shadow.lg,
    ...(Platform.OS === 'web' && {
      cursor: 'pointer',
    } as any),
  },
  requestInfoButtonText: {
    color: 'white',
    fontSize: theme.fontSize.base,
    fontWeight: 'bold',
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.background,
  },
  loadingText: {
    marginTop: theme.spacing.md,
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: theme.colors.background,
    paddingHorizontal: theme.spacing.lg,
  },
  errorText: {
    marginTop: theme.spacing.md,
    fontSize: theme.fontSize.lg,
    fontWeight: '600',
    color: theme.colors.error,
    textAlign: 'center',
  },
  retryButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    marginTop: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  retryButtonText: {
    color: 'white',
    fontSize: theme.fontSize.base,
    fontWeight: '600',
  },
  heroSection: {
    height: 250,
    position: 'relative',
  },
  backButton: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 50 : StatusBar.currentHeight ? StatusBar.currentHeight + 10 : 30,
    left: theme.spacing.md,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 100,
    ...(Platform.OS === 'web' && {
      cursor: 'pointer',
    } as any),
  },
  heroImage: {
    width: '100%',
    height: '100%',
  },
  heroImagePlaceholder: {
    backgroundColor: theme.colors.primary,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyState: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: theme.spacing.xl,
    paddingHorizontal: theme.spacing.lg,
  },
  emptyStateText: {
    fontSize: theme.fontSize.base,
    fontWeight: '600',
    color: theme.colors.text,
    marginTop: theme.spacing.sm,
  },
  emptyStateSubtext: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginTop: theme.spacing.xs,
    lineHeight: 20,
  },
  contactValueMuted: {
    color: theme.colors.textSecondary,
    fontStyle: 'italic',
  },
  heroOverlay: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    // Dark enough for white text over any photo (WCAG 1.4.3).
    backgroundColor: 'rgba(0, 0, 0, 0.65)',
    padding: theme.spacing.lg,
  },
  schoolName: {
    fontSize: theme.fontSize.xxl,
    fontWeight: 'bold',
    color: 'white',
    marginBottom: theme.spacing.sm,
  },
  heroInfo: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: theme.spacing.md,
  },
  heroRating: {
    color: '#fcd34d',
    fontSize: theme.fontSize.lg,
  },
  heroLocation: {
    color: 'white',
    fontSize: theme.fontSize.base,
  },
  tabContainer: {
    backgroundColor: theme.colors.surface,
    paddingVertical: theme.spacing.xs,
    ...theme.shadow.sm,
  },
  tabList: {
    padding: theme.spacing.xs,
  },
  tab: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
  },
  pressed: {
    opacity: 0.7,
  },
  activeTab: {
    borderBottomWidth: 2,
    borderBottomColor: theme.colors.primary,
  },
  tabText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
  },
  activeTabText: {
    color: theme.colors.primary,
    fontWeight: '600',
  },
  tabContent: {
    padding: theme.spacing.md,
    backgroundColor: theme.colors.surface,
    marginBottom: 80,
  },
  sectionTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: theme.spacing.md,
  },
  description: {
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
    lineHeight: 24,
    marginBottom: theme.spacing.lg,
  },
  featuresContainer: {
    marginBottom: theme.spacing.lg,
  },
  featureItem: {
    flexDirection: 'row',
    marginBottom: theme.spacing.sm,
  },
  featureBullet: {
    fontSize: theme.fontSize.base,
    color: theme.colors.primary,
    marginRight: theme.spacing.sm,
  },
  featureText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
    flex: 1,
  },
  programCard: {
    backgroundColor: theme.colors.background,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    marginBottom: theme.spacing.md,
  },
  programName: {
    fontSize: theme.fontSize.lg,
    fontWeight: '600',
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  programDuration: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.xs,
  },
  programDescription: {
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
  },
  galleryImage: {
    width: screenWidth - theme.spacing.xl,
    height: 200,
    marginRight: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
  },
  contactInfo: {
    marginBottom: theme.spacing.lg,
  },
  contactLabel: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    marginTop: theme.spacing.sm,
  },
  contactValue: {
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
    marginBottom: theme.spacing.sm,
  },
  mapPlaceholder: {
    height: 200,
    backgroundColor: theme.colors.border,
    borderRadius: theme.borderRadius.md,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mapPlaceholderText: {
    color: theme.colors.textSecondary,
    fontSize: theme.fontSize.base,
    marginTop: theme.spacing.sm,
  },
  reviewHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.md,
  },
  writeReviewButton: {
    backgroundColor: theme.colors.primary,
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
  },
  writeReviewButtonText: {
    color: 'white',
    fontSize: theme.fontSize.sm,
    fontWeight: '600',
  },
  ratingOverview: {
    flexDirection: 'row',
    marginBottom: theme.spacing.lg,
    backgroundColor: theme.colors.background,
    padding: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
  },
  ratingLeft: {
    alignItems: 'center',
    marginRight: theme.spacing.xl,
  },
  ratingNumber: {
    fontSize: theme.fontSize.xxxl,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  ratingStars: {
    fontSize: theme.fontSize.lg,
    color: theme.colors.warning,
    marginVertical: theme.spacing.xs,
  },
  totalReviews: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
  },
  ratingDistribution: {
    flex: 1,
  },
  ratingBar: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: theme.spacing.xs,
  },
  ratingBarLabel: {
    width: 20,
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
  },
  ratingBarContainer: {
    flex: 1,
    height: 8,
    backgroundColor: theme.colors.border,
    borderRadius: 4,
    marginHorizontal: theme.spacing.sm,
    overflow: 'hidden',
  },
  ratingBarFill: {
    height: '100%',
    backgroundColor: theme.colors.secondary,
  },
  ratingBarCount: {
    width: 30,
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    textAlign: 'right',
  },
  contactButton: {
    position: 'absolute',
    bottom: theme.spacing.lg,
    right: theme.spacing.lg,
    backgroundColor: theme.colors.secondary,
    paddingHorizontal: theme.spacing.xl,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.full,
    ...theme.shadow.lg,
  },
  contactButtonText: {
    color: 'white',
    fontSize: theme.fontSize.base,
    fontWeight: 'bold',
  },
  loginModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.6)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: theme.spacing.lg,
  },
  loginModalContainer: {
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.xl,
    width: '100%',
    maxWidth: 400,
    alignItems: 'center',
    ...theme.shadow.xl,
  },
  loginModalTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.sm,
  },
  loginModalMessage: {
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    marginBottom: theme.spacing.xl,
    lineHeight: 22,
  },
  loginModalButtons: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    width: '100%',
  },
  loginModalButton: {
    flex: 1,
    paddingVertical: theme.spacing.md,
    borderRadius: theme.borderRadius.md,
    alignItems: 'center',
  },
  loginModalCancelButton: {
    backgroundColor: theme.colors.border,
  },
  loginModalCancelText: {
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
    fontWeight: '600',
  },
  loginModalLoginButton: {
    backgroundColor: theme.colors.primary,
  },
  loginModalLoginText: {
    fontSize: theme.fontSize.base,
    color: 'white',
    fontWeight: '600',
  },
});

export default FlightSchoolDetailScreen;