import React, { useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import { useAuth } from '../context/AuthContext';
import MoreMenu from './MoreMenu';
import ReportModal from './ReportModal';
import LoginRequiredModal from './LoginRequiredModal';
import { ReportTarget, isReportableId } from '../services/ReportService';

interface ReportContentMenuProps {
  target: ReportTarget;
  /** Lower-case noun for the copy, e.g. "review" or "post". */
  targetNoun: string;
  /**
   * Called before leaving for the Login screen. Pass the close handler of a
   * surrounding modal, otherwise it stays on top of the Login screen.
   */
  onLeave?: () => void;
}

/**
 * "…" menu with a Report action for user-generated content. Guests are asked
 * to log in; signed-in members pick a reason in ReportModal.
 */
const ReportContentMenu: React.FC<ReportContentMenuProps> = ({ target, targetNoun, onLeave }) => {
  const navigation = useNavigation<any>();
  const { state } = useAuth();
  const [reportVisible, setReportVisible] = useState(false);
  const [loginVisible, setLoginVisible] = useState(false);

  if (!isReportableId(target.id)) return null;

  const startReport = () => {
    if (!state.isAuthenticated) {
      setLoginVisible(true);
      return;
    }
    setReportVisible(true);
  };

  return (
    <>
      <MoreMenu
        accessibilityLabel={`More options for this ${targetNoun}`}
        testID={`more-${target.type}-${target.id}`}
        items={[{ key: 'report', label: 'Report', icon: 'flag-outline', destructive: true, onPress: startReport }]}
      />
      {reportVisible && (
        <ReportModal
          visible
          target={target}
          targetNoun={targetNoun}
          onClose={() => setReportVisible(false)}
        />
      )}
      <LoginRequiredModal
        visible={loginVisible}
        action={`report this ${targetNoun}`}
        onClose={() => setLoginVisible(false)}
        onLogin={() => {
          setLoginVisible(false);
          onLeave?.();
          navigation.navigate('Login');
        }}
      />
    </>
  );
};

export default ReportContentMenu;
