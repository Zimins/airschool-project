import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  Modal,
  TouchableOpacity,
  Pressable,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigation/AppNavigator';
import { theme } from '../styles/theme';
import { Heading, dialogProps } from './a11y';

type NavigationProp = NativeStackNavigationProp<RootStackParamList>;

interface MenuModalProps {
  visible: boolean;
  onClose: () => void;
}

const MenuModal: React.FC<MenuModalProps> = ({ visible, onClose }) => {
  const navigation = useNavigation<NavigationProp>();

  const menuItems = [
    {
      id: 'community',
      label: 'Community Board',
      icon: 'chatbubbles-outline',
      onPress: () => {
        navigation.navigate('CommunityBoard' as any);
        onClose();
      },
    },
    {
      id: 'study',
      label: 'Study Board',
      icon: 'school-outline',
      onPress: () => {
        navigation.navigate('StudyBoard' as any);
        onClose();
      },
    },
  ];

  return (
    <Modal
      visible={visible}
      transparent={true}
      animationType="fade"
      onRequestClose={onClose}
      {...dialogProps({ labelledBy: 'menu-modal-title' })}
    >
      <View style={styles.backdrop}>
        {/* Click-outside area; keyboard users close the menu with Escape or Close. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} focusable={false} aria-hidden />
        <View style={styles.menuContainer}>
          <View style={styles.menuHeader}>
            <Heading level={2} nativeID="menu-modal-title" style={styles.menuTitle}>Menu</Heading>
            <TouchableOpacity onPress={onClose} accessibilityRole="button" accessibilityLabel="Close menu">
              <Ionicons name="close" size={24} color={theme.colors.text} />
            </TouchableOpacity>
          </View>

          {menuItems.map((item) => (
            <TouchableOpacity
              key={item.id}
              style={styles.menuItem}
              onPress={item.onPress}
              accessibilityRole="button"
            >
              <Ionicons
                name={item.icon as any}
                size={24}
                color={theme.colors.primary}
              />
              <Text style={styles.menuItemText}>{item.label}</Text>
              <Ionicons
                name="chevron-forward"
                size={20}
                color={theme.colors.textSecondary}
              />
            </TouchableOpacity>
          ))}
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
    justifyContent: 'flex-start',
    paddingTop: 100,
  },
  menuContainer: {
    backgroundColor: theme.colors.surface,
    marginHorizontal: theme.spacing.lg,
    borderRadius: theme.borderRadius.xl,
    padding: theme.spacing.lg,
    ...theme.shadow.xl,
  },
  menuHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: theme.spacing.lg,
  },
  menuTitle: {
    fontSize: theme.fontSize.xl,
    fontWeight: 'bold',
    color: theme.colors.text,
  },
  menuItem: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: theme.spacing.md,
    paddingHorizontal: theme.spacing.sm,
    borderRadius: theme.borderRadius.md,
    marginBottom: theme.spacing.sm,
  },
  menuItemText: {
    flex: 1,
    fontSize: theme.fontSize.base,
    color: theme.colors.text,
    marginLeft: theme.spacing.md,
    fontWeight: '500',
  },
});

export default MenuModal;