import React, { useState, useEffect, useMemo, useCallback, useDeferredValue } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TextInput,
  TouchableOpacity,
  Image,
  ActivityIndicator,
  Platform,
  ScrollView,
  Alert,
  Linking,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Ionicons } from '@expo/vector-icons';
import { Link, useFocusEffect, useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/AppNavigator';
import { LEGAL_DOCUMENT_ROUTES } from '../navigation/linking';
import { LEGAL_DOCUMENT_LABELS, LEGAL_DOCUMENT_SLUGS } from '../services/LegalDocumentService';
import { theme } from '../styles/theme';
import { FlightSchoolService, loadSchoolRatings } from '../services/FlightSchoolService';
import { rankSchools } from '../utils/schoolRatings';
import { FlightSchool } from '../types/flightSchool';
import FlightSchoolCard from '../components/FlightSchoolCard';
import ProfileMenu from '../components/ProfileMenu';
import ProfileSettingsModal from '../components/ProfileSettingsModal';
import { useAuth } from '../context/AuthContext';
import { usePasswordReset } from '../../App';
import { useAppSettings } from '../context/AppSettingsContext';
import { US_STATES } from '../data/usStates';
import { Heading, StatusMessage, fieldA11yProps, pressedProps, visuallyHidden } from '../components/a11y';

type NavigationProp = NativeStackNavigationProp<RootStackParamList, 'Home'>;

const HomeScreen = () => {
  const navigation = useNavigation<NavigationProp>();
  const { state, actions } = useAuth();
  const { user, session } = state;
  const { isFromPasswordReset } = usePasswordReset();
  const { settings } = useAppSettings();
  const isAdmin = session?.role === 'admin';
  const [searchQuery, setSearchQuery] = useState('');
  // Deferred query keeps typing responsive: the expensive filtering + list
  // update runs against this lagging value instead of blocking every keystroke.
  const deferredQuery = useDeferredValue(searchQuery);
  const [isLoading, setIsLoading] = useState(true);
  const [filteredSchools, setFilteredSchools] = useState<FlightSchool[]>([]);
  const [allSchools, setAllSchools] = useState<FlightSchool[]>([]);
  const [selectedTag, setSelectedTag] = useState('All');
  const [selectedState, setSelectedState] = useState('All');
  const [showProfileMenu, setShowProfileMenu] = useState(false);
  const [showProfileSettings, setShowProfileSettings] = useState(false);
  const [flightSchoolService] = useState(() => new FlightSchoolService());
  const schoolsLoaded = React.useRef(false);

  // Helper function to normalize city names
  const normalizeCity = (city: string | null | undefined): string => {
    return (city || 'Unknown').trim().toLowerCase();
  };

  // Cap the nationwide city chip row: there are ~490 cities, which is
  // unusable as a single horizontal strip. When no state is selected we show
  // only the busiest cities (by school count) and let the search box handle
  // the long tail; when a state IS selected we show every city in that state.
  const MAX_CITY_CHIPS = 20;
  const cityTags = useMemo(() => {
    const scoped =
      selectedState === 'All'
        ? allSchools
        : allSchools.filter(school => school.state === selectedState);

    const counts = new Map<string, number>();
    scoped.forEach(school => {
      const city = school.city?.trim();
      if (city) counts.set(city, (counts.get(city) || 0) + 1);
    });

    let cities = Array.from(counts.keys());
    if (selectedState === 'All' && cities.length > MAX_CITY_CHIPS) {
      cities = cities
        .sort((a, b) => (counts.get(b)! - counts.get(a)!) || a.localeCompare(b))
        .slice(0, MAX_CITY_CHIPS);
    }
    cities.sort((a, b) => a.localeCompare(b));
    return ['All', ...cities];
  }, [allSchools, selectedState]);

  // US state tags — only the states that actually have schools, ordered by the
  // canonical US_STATES list. Empty (besides "All") when no school has a state,
  // in which case the state filter bar is hidden.
  const stateTags = useMemo(() => {
    const present = new Set(
      allSchools.map(school => school.state).filter((s): s is string => Boolean(s)),
    );
    const ordered = US_STATES.filter(state => present.has(state));
    return ['All', ...ordered];
  }, [allSchools]);

  // Auto-open profile settings when coming from password reset email
  useEffect(() => {
    if (isFromPasswordReset && session) {
      console.log('🔑 Opening profile settings from password reset email');
      setShowProfileSettings(true);
      // Don't reset the flag here - let ProfileSettingsModal handle it
    }
  }, [isFromPasswordReset, session]);

  useEffect(() => {
    if (!isLoading && allSchools.length > 0) {
      let filtered = allSchools;

      // Filter by city tag with normalized comparison
      if (selectedTag !== 'All') {
        filtered = filtered.filter(school =>
          normalizeCity(school.city) === normalizeCity(selectedTag)
        );
      }

      // Filter by US state
      if (selectedState !== 'All') {
        filtered = filtered.filter(school => school.state === selectedState);
      }

      // Filter by search query (uses the deferred value for responsiveness)
      const query = deferredQuery.trim().toLowerCase();
      if (query) {
        filtered = filtered.filter(
          school =>
            school.name.toLowerCase().includes(query) ||
            school.location.toLowerCase().includes(query),
        );
      }

      setFilteredSchools(filtered);
    }
  }, [deferredQuery, selectedTag, selectedState, allSchools, isLoading]);

  const loadFlightSchools = useCallback(async () => {
    if (__DEV__) {
      console.log('🔄 Loading flight schools from Supabase...');
    }
    setIsLoading(true);

    try {
      const schools = await flightSchoolService.getAllFlightSchools();
      if (__DEV__) {
        console.log(`✅ Loaded ${schools.length} flight schools from database`);
      }
      schoolsLoaded.current = schools.length > 0;
      setAllSchools(schools);
      setFilteredSchools(schools);
    } catch (error) {
      if (__DEV__) {
        console.error('❌ Error loading flight schools:', error);
        console.error('💾 Database connection failed - no fallback data available');
      }

      // Show empty state instead of mock data
      setAllSchools([]);
      setFilteredSchools([]);
    } finally {
      setIsLoading(false);
    }
  }, [flightSchoolService]);

  // Home stays mounted. On return refresh only ratings, keeping the current
  // search/filter and avoiding another download of all schools and programs.
  useFocusEffect(useCallback(() => {
    if (!schoolsLoaded.current) {
      loadFlightSchools();
      return;
    }
    let active = true;
    loadSchoolRatings().then(statsFor => {
      if (active) setAllSchools(schools => rankSchools(schools, statsFor));
    });
    return () => { active = false; };
  }, [loadFlightSchools]));

  const handleSchoolPress = useCallback(
    (schoolId: string) => {
      navigation.navigate('FlightSchoolDetail', { schoolId });
    },
    [navigation],
  );

  const handleSocialMediaPress = async (platform: 'instagram' | 'tiktok') => {
    const urls = {
      instagram: 'https://www.instagram.com/preflightnet',
      tiktok: 'https://www.tiktok.com/@preflightnet',
    };

    const url = urls[platform];

    try {
      const supported = await Linking.canOpenURL(url);
      if (supported) {
        await Linking.openURL(url);
      } else {
        if (Platform.OS === 'web') {
          window.alert(`Cannot open ${platform} URL`);
        } else {
          Alert.alert('Error', `Cannot open ${platform} URL`);
        }
      }
    } catch (error) {
      console.error(`Error opening ${platform}:`, error);
      if (Platform.OS === 'web') {
        window.alert(`Failed to open ${platform}`);
      } else {
        Alert.alert('Error', `Failed to open ${platform}`);
      }
    }
  };

  // Heavy gradient header — memoized so it is NOT rebuilt on every keystroke.
  // The search input lives below this memo, so typing only re-renders the
  // cheap input row, not the gradient/title/buttons subtree.
  const headerGradient = useMemo(
    () => (
      <LinearGradient
        colors={theme.colors.gradient.primary as any}
        style={styles.gradientHeader}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
      >
        <View style={styles.headerContent}>
          <View style={styles.headerTop}>
            <View style={styles.headerTitleBlock}>
              <Heading level={1} style={styles.headerTitle}>{settings.app_name}</Heading>
              <Text style={styles.headerTagline}>{settings.app_tagline}</Text>
            </View>
            <View style={styles.headerButtons}>
              {isAdmin && (
                <TouchableOpacity
                  style={styles.adminButton}
                  onPress={() => navigation.navigate('Admin')}
                  accessibilityRole="button"
                  accessibilityLabel="Open admin dashboard"
                >
                  <Ionicons name="shield-checkmark-outline" size={28} color="white" />
                </TouchableOpacity>
              )}
              {user ? (
                <TouchableOpacity
                  style={styles.profileButton}
                  onPress={() => setShowProfileMenu(true)}
                  accessibilityRole="button"
                  accessibilityLabel="Open profile menu"
                >
                  <Ionicons name="person-circle-outline" size={32} color="white" />
                </TouchableOpacity>
              ) : (
                <TouchableOpacity
                  style={styles.profileButton}
                  onPress={() => navigation.navigate('Login')}
                  accessibilityRole="button"
                  accessibilityLabel="Sign in"
                >
                  <Ionicons name="person-circle-outline" size={32} color="white" />
                </TouchableOpacity>
              )}
            </View>
          </View>

          <Text style={styles.headerSubtitle}>Find the perfect partner to realize your aviation dreams</Text>
        </View>
      </LinearGradient>
    ),
    [settings.app_name, settings.app_tagline, isAdmin, user, navigation],
  );

  const renderHeader = () => (
    <View style={styles.headerWrapper}>
      {headerGradient}

      <View style={styles.searchSection}>
        <View style={styles.searchContainer}>
          <Ionicons name="search" size={20} color={theme.colors.textSecondary} style={styles.searchIcon} />
          <TextInput
            style={styles.searchInput}
            placeholder="Search by school name or location..."
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholderTextColor={theme.colors.textSecondary}
            {...fieldA11yProps('Search flight schools by name or location')}
          />
        </View>
      </View>

      <View style={styles.boardButtonsContainer}>
        <TouchableOpacity
          style={styles.boardButton}
          onPress={() => navigation.navigate('CommunityBoard')}
          accessibilityRole="button"
          accessibilityLabel="Community Board"
        >
          <Ionicons name="chatbubbles-outline" size={24} color={theme.colors.primary} />
          <Text style={styles.boardButtonText}>Community Board</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.boardButton}
          onPress={() => navigation.navigate('StudyBoard')}
          accessibilityRole="button"
          accessibilityLabel="Study Board"
        >
          <Ionicons name="school-outline" size={24} color={theme.colors.secondary} />
          <Text style={styles.boardButtonText}>Study Board</Text>
        </TouchableOpacity>
      </View>

      {stateTags.length > 1 && (
        <View style={styles.stateFilterSection} role="group" aria-labelledby="home-state-filter-label">
          <Text nativeID="home-state-filter-label" style={styles.stateFilterLabel}>Filter by US State</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tagsContainer}>
            {stateTags.map(state => (
              <TouchableOpacity
                key={state}
                style={[styles.tagButton, selectedState === state && styles.tagButtonActive]}
                onPress={() => {
                  // City chips are scoped to the selected state, so drop any
                  // city selection that may no longer be visible.
                  setSelectedState(state);
                  setSelectedTag('All');
                }}
                accessibilityRole="button"
                {...pressedProps(selectedState === state)}
              >
                <Text style={[styles.tagText, selectedState === state && styles.tagTextActive]}>{state}</Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}

      <View style={styles.stateFilterSection} role="group" aria-labelledby="home-city-filter-label">
        <Text nativeID="home-city-filter-label" style={styles.stateFilterLabel}>
          {selectedState === 'All' ? 'Popular Cities' : 'Filter by City'}
        </Text>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tagsContainer}>
          {cityTags.map(tag => (
            <TouchableOpacity
              key={tag}
              style={[styles.tagButton, selectedTag === tag && styles.tagButtonActive]}
              onPress={() => setSelectedTag(tag)}
              accessibilityRole="button"
              {...pressedProps(selectedTag === tag)}
            >
              <Text style={[styles.tagText, selectedTag === tag && styles.tagTextActive]}>{tag}</Text>
            </TouchableOpacity>
          ))}
        </ScrollView>
      </View>

      <Heading level={2} style={visuallyHidden}>Flight schools</Heading>
      <StatusMessage
        message={
          isLoading
            ? 'Loading flight schools'
            : `${filteredSchools.length} ${filteredSchools.length === 1 ? 'flight school' : 'flight schools'} found`
        }
      />
    </View>
  );

  // Stable list callbacks so React.memo(FlightSchoolCard) actually skips
  // re-rendering rows while typing in the search box.
  const keyExtractor = useCallback((item: FlightSchool) => item.id, []);
  const renderItem = useCallback(
    ({ item }: { item: FlightSchool }) => <FlightSchoolCard school={item} onPress={handleSchoolPress} />,
    [handleSchoolPress],
  );

  const renderFooter = () => (
    <View style={styles.footerWrapper}>
      <Heading level={2} style={styles.footerTitle}>Follow Us</Heading>
      <Text style={styles.footerSubtitle}>Stay connected for the latest updates</Text>

      <View style={styles.socialButtonsContainer}>
        <TouchableOpacity
          style={styles.socialButton}
          onPress={() => handleSocialMediaPress('instagram')}
          accessibilityRole="link"
        >
          {/* Darker end stops keep the white label above 4.5:1. */}
          <LinearGradient
            colors={['#833AB4', '#C13584', '#C2185B']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.socialButtonGradient}
          >
            <Ionicons name="logo-instagram" size={28} color="white" />
            <Text style={styles.socialButtonText}>Instagram</Text>
          </LinearGradient>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.socialButton}
          onPress={() => handleSocialMediaPress('tiktok')}
          accessibilityRole="link"
        >
          <LinearGradient
            colors={['#000000', '#010101']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.socialButtonGradient}
          >
            <Ionicons name="logo-tiktok" size={28} color="white" />
            <Text style={styles.socialButtonText}>TikTok</Text>
          </LinearGradient>
        </TouchableOpacity>
      </View>

      {/* Real links (an <a href> on web), so they can be opened in a new tab or shared. */}
      <View style={styles.footerLinks}>
        {LEGAL_DOCUMENT_SLUGS.map((slug) => (
          <Link<RootStackParamList> key={slug} screen={LEGAL_DOCUMENT_ROUTES[slug]} style={styles.footerLink}>
            {LEGAL_DOCUMENT_LABELS[slug]}
          </Link>
        ))}
      </View>

      <Text style={styles.footerCopyright}>© {new Date().getFullYear()} {settings.app_name}. All rights reserved.</Text>
    </View>
  );

  return (
    <View style={styles.container}>
      {/* The whole scrolling page is the main landmark: the list items cannot be
          wrapped separately, and a banner/contentinfo inside main is invalid. */}
      <FlatList
        role="main"
        data={filteredSchools}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListHeaderComponent={renderHeader()}
        ListFooterComponent={renderFooter}
        ListEmptyComponent={
          isLoading ? (
            <View style={styles.listLoadingContainer}>
              <ActivityIndicator size="large" color={theme.colors.primary} accessibilityLabel="Loading" />
              <Text style={styles.listLoadingText}>Loading flight schools...</Text>
            </View>
          ) : allSchools.length === 0 ? (
            // Schools never loaded — this is a genuine data/connection failure.
            <View style={styles.emptyContainer}>
              <Ionicons name="warning-outline" size={48} color={theme.colors.error} />
              <Text style={styles.emptyText} role="alert">Database Connection Failed</Text>
              <Text style={styles.emptySubtext}>Please check Supabase configuration and ensure flight_schools table exists.</Text>
              <TouchableOpacity style={styles.retryButton} onPress={loadFlightSchools} accessibilityRole="button">
                <Ionicons name="refresh-outline" size={20} color="white" />
                <Text style={styles.retryButtonText}>Retry</Text>
              </TouchableOpacity>
            </View>
          ) : (
            // Schools loaded fine; the current search/filter just matched nothing.
            <View style={styles.emptyContainer}>
              <Ionicons name="search-outline" size={48} color={theme.colors.textSecondary} />
              <Text style={styles.noResultsText}>No schools found</Text>
              <Text style={styles.emptySubtext}>Try a different search term or filter.</Text>
            </View>
          )
        }
        contentContainerStyle={styles.listContent}
        showsVerticalScrollIndicator={false}
      />

      <ProfileMenu
        visible={showProfileMenu}
        onClose={() => setShowProfileMenu(false)}
        user={user}
        session={session}
        onLogout={async () => {
          console.log('🔴 HomeScreen: Logout triggered');
          setShowProfileMenu(false);
          await actions.logout();
          console.log('✅ HomeScreen: Logout completed, staying on Home page');
          // 이미 Home 화면이므로 페이지 이동 불필요
          // 상태가 업데이트되어 UI가 자동으로 변경됩니다
        }}
        onNavigateToAdmin={() => navigation.navigate('Admin')}
        onShowProfileSettings={() => setShowProfileSettings(true)}
      />

      <ProfileSettingsModal
        visible={showProfileSettings}
        onClose={() => setShowProfileSettings(false)}
        user={user}
        session={session}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: theme.colors.background,
  },
  listLoadingContainer: {
    paddingVertical: theme.spacing.xxxl,
    justifyContent: 'center',
    alignItems: 'center',
  },
  listLoadingText: {
    marginTop: theme.spacing.md,
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
  },
  emptyContainer: {
    paddingVertical: theme.spacing.xxxl,
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyText: {
    marginTop: theme.spacing.md,
    fontSize: theme.fontSize.lg,
    fontWeight: '600',
    color: theme.colors.error,
    textAlign: 'center',
  },
  emptySubtext: {
    marginTop: theme.spacing.sm,
    fontSize: theme.fontSize.base,
    color: theme.colors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
    paddingHorizontal: theme.spacing.lg,
  },
  noResultsText: {
    marginTop: theme.spacing.md,
    fontSize: theme.fontSize.lg,
    fontWeight: '600',
    color: theme.colors.text,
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
  headerWrapper: {
    marginBottom: theme.spacing.lg,
  },
  gradientHeader: {
    paddingTop: Platform.OS === 'ios' ? 50 : 30,
    paddingBottom: theme.spacing.xl,
    borderBottomLeftRadius: theme.borderRadius.xxl,
    borderBottomRightRadius: theme.borderRadius.xxl,
  },
  headerContent: {
    paddingHorizontal: theme.spacing.lg,
  },
  headerTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  // Lets a long app name wrap instead of pushing the buttons off screen (200% zoom).
  headerTitleBlock: {
    flexShrink: 1,
  },
  headerTitle: {
    fontSize: theme.fontSize.display,
    fontWeight: 'bold',
    color: 'white',
    letterSpacing: -1,
  },
  headerTagline: {
    fontSize: theme.fontSize.sm,
    color: 'rgba(255, 255, 255, 0.92)',
    marginTop: theme.spacing.xs,
  },
  headerButtons: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  adminButton: {
    padding: theme.spacing.sm,
    marginRight: theme.spacing.xs,
  },
  profileButton: {
    padding: theme.spacing.sm,
  },
  headerSubtitle: {
    fontSize: theme.fontSize.xl,
    color: 'white',
    lineHeight: 28,
    fontWeight: '300',
  },
  searchSection: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
    marginTop: -theme.spacing.lg,
  },
  searchContainer: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    height: 56,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.xl,
    paddingHorizontal: theme.spacing.md,
    ...theme.shadow.lg,
  },
  searchIcon: {
    marginRight: theme.spacing.sm,
  },
  searchInput: {
    flex: 1,
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
  },
  boardButtonsContainer: {
    flexDirection: 'row',
    paddingHorizontal: theme.spacing.lg,
    marginTop: theme.spacing.md,
    marginBottom: theme.spacing.md,
    gap: theme.spacing.md,
  },
  boardButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.colors.surface,
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
    borderRadius: theme.borderRadius.lg,
    gap: theme.spacing.sm,
    ...theme.shadow.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  boardButtonText: {
    fontSize: theme.fontSize.base,
    fontWeight: '600',
    color: theme.colors.text,
  },
  tagsContainer: {
    paddingHorizontal: theme.spacing.lg,
    // Room for the keyboard focus ring, which the scroll view would clip.
    paddingVertical: theme.spacing.xs,
    marginBottom: theme.spacing.xs,
  },
  stateFilterSection: {
    marginTop: theme.spacing.xs,
  },
  stateFilterLabel: {
    fontSize: theme.fontSize.sm,
    fontWeight: '600',
    color: theme.colors.textSecondary,
    paddingHorizontal: theme.spacing.lg,
  },
  tagButton: {
    paddingHorizontal: theme.spacing.lg,
    paddingVertical: theme.spacing.sm,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.full,
    marginRight: theme.spacing.sm,
    borderWidth: 1,
    borderColor: theme.colors.border,
  },
  tagButtonActive: {
    backgroundColor: theme.colors.primary,
    borderColor: theme.colors.primary,
  },
  tagText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
    fontWeight: '500',
  },
  tagTextActive: {
    color: 'white',
    fontWeight: '600',
  },
  listContent: {
    paddingBottom: theme.spacing.lg,
  },
  footerWrapper: {
    backgroundColor: theme.colors.surface,
    paddingVertical: theme.spacing.xxxl,
    paddingHorizontal: theme.spacing.lg,
    marginTop: theme.spacing.xl,
    borderTopWidth: 1,
    borderTopColor: theme.colors.border,
    alignItems: 'center',
  },
  footerTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: 'bold',
    color: theme.colors.text,
    marginBottom: theme.spacing.xs,
  },
  footerSubtitle: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    marginBottom: theme.spacing.xl,
  },
  socialButtonsContainer: {
    flexDirection: 'row',
    gap: theme.spacing.md,
    marginBottom: theme.spacing.xl,
    width: '100%',
    maxWidth: 600,
  },
  socialButton: {
    flex: 1,
    borderRadius: theme.borderRadius.lg,
    overflow: 'hidden',
    ...theme.shadow.md,
  },
  socialButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.lg,
    gap: theme.spacing.sm,
  },
  socialButtonText: {
    color: 'white',
    fontSize: theme.fontSize.base,
    fontWeight: '600',
  },
  footerLinks: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    columnGap: theme.spacing.lg,
    rowGap: theme.spacing.sm,
    marginBottom: theme.spacing.md,
    maxWidth: 600,
  },
  footerLink: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    textDecorationLine: 'underline',
  },
  footerCopyright: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.textSecondary,
    textAlign: 'center',
  },
});

export default HomeScreen;
