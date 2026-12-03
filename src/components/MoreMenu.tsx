import React, { useRef, useState } from 'react';
import { Dimensions, Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { theme } from '../styles/theme';
import { activateOnSpace, dialogProps } from './a11y';

export interface MoreMenuItem {
  key: string;
  label: string;
  icon?: keyof typeof Ionicons.glyphMap;
  destructive?: boolean;
  onPress: () => void;
}

interface MoreMenuProps {
  items: MoreMenuItem[];
  /** Screen-reader name of the "…" button. */
  accessibilityLabel?: string;
  testID?: string;
}

const MENU_WIDTH = 180;

/**
 * Low-key "…" button that opens a small menu next to it. Used to keep
 * secondary actions such as Report out of the way until someone looks for them.
 */
const MoreMenu: React.FC<MoreMenuProps> = ({ items, accessibilityLabel = 'More options', testID }) => {
  const anchorRef = useRef<View>(null);
  const [anchor, setAnchor] = useState<{ x: number; y: number; width: number; height: number } | null>(null);

  const open = () => {
    const node = anchorRef.current;
    if (!node) return;
    node.measureInWindow((x, y, width, height) => setAnchor({ x, y, width, height }));
  };
  const close = () => setAnchor(null);

  const windowWidth = Dimensions.get('window').width;
  const left = anchor ? Math.max(8, Math.min(anchor.x + anchor.width - MENU_WIDTH, windowWidth - MENU_WIDTH - 8)) : 0;
  const top = anchor ? anchor.y + anchor.height + 4 : 0;

  return (
    <>
      <View ref={anchorRef} collapsable={false}>
        <Pressable
          onPress={open}
          style={({ pressed }) => [styles.trigger, pressed && styles.triggerPressed]}
          accessibilityRole="button"
          accessibilityLabel={accessibilityLabel}
          aria-expanded={!!anchor}
          {...({ 'aria-haspopup': 'menu' } as {})}
          hitSlop={8}
          testID={testID}
        >
          <Ionicons name="ellipsis-horizontal" size={18} color={theme.colors.textSecondary} />
        </Pressable>
      </View>

      <Modal
        visible={!!anchor}
        transparent
        animationType="none"
        onRequestClose={close}
        {...dialogProps({ label: accessibilityLabel })}
      >
        {/* Click-outside area; keyboard users close the menu with Escape. */}
        <Pressable style={StyleSheet.absoluteFill} onPress={close} focusable={false} aria-hidden />
        <View style={[styles.menu, { top, left }]} role="menu" accessibilityLabel={accessibilityLabel}>
          {items.map((item) => (
            <Pressable
              key={item.key}
              onPress={() => {
                close();
                item.onPress();
              }}
              style={({ pressed }) => [styles.item, pressed && styles.itemPressed]}
              role="menuitem"
              {...activateOnSpace(() => {
                close();
                item.onPress();
              })}
            >
              {item.icon && (
                <Ionicons
                  name={item.icon}
                  size={16}
                  color={item.destructive ? theme.colors.error : theme.colors.text}
                  style={styles.itemIcon}
                />
              )}
              <Text style={[styles.itemText, item.destructive && styles.itemTextDestructive]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  trigger: {
    padding: theme.spacing.xs,
    borderRadius: theme.borderRadius.full,
    ...(Platform.OS === 'web' && ({ cursor: 'pointer' } as any)),
  },
  triggerPressed: {
    backgroundColor: theme.colors.border,
  },
  menu: {
    position: 'absolute',
    width: MENU_WIDTH,
    backgroundColor: theme.colors.surface,
    borderRadius: theme.borderRadius.md,
    borderWidth: 1,
    borderColor: theme.colors.border,
    paddingVertical: theme.spacing.xs,
    ...theme.shadow.lg,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: theme.spacing.md,
    paddingVertical: theme.spacing.sm + 2,
    ...(Platform.OS === 'web' && ({ cursor: 'pointer' } as any)),
  },
  itemPressed: {
    backgroundColor: theme.colors.background,
  },
  itemIcon: {
    marginRight: theme.spacing.sm,
  },
  itemText: {
    fontSize: theme.fontSize.sm,
    color: theme.colors.text,
  },
  itemTextDestructive: {
    color: theme.colors.error,
  },
});

export default MoreMenu;
