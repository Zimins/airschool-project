import React from 'react';
import { View, Text, ActivityIndicator, StyleSheet } from 'react-native';

interface WebButtonProps {
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  title: string;
  style?: any;
  textStyle?: any;
}

const WebButton: React.FC<WebButtonProps> = ({ 
  onPress, 
  disabled, 
  loading, 
  title, 
  style,
  textStyle 
}) => {
  const handleClick = (e: React.MouseEvent) => {
    e.preventDefault();
    if (!disabled && !loading) {
      onPress();
    }
  };

  // A <div> is not a button: give it the role, a Tab stop and Enter/Space.
  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (!disabled && !loading) {
        onPress();
      }
    }
  };

  return (
    <div
      role="button"
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || loading || undefined}
      aria-busy={loading || undefined}
      aria-label={title}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      style={{
        ...styles.button,
        ...style,
        opacity: disabled || loading ? 0.6 : 1,
        cursor: disabled || loading ? 'not-allowed' : 'pointer',
      }}
    >
      {loading ? (
        <ActivityIndicator color="white" accessibilityLabel="Loading" />
      ) : (
        <Text style={[styles.text, textStyle]}>{title}</Text>
      )}
    </div>
  );
};

const styles = StyleSheet.create({
  button: {
    display: 'flex',
    justifyContent: 'center',
    alignItems: 'center',
    minHeight: 48,
    userSelect: 'none',
  },
  text: {
    color: 'white',
  },
});

export default WebButton;