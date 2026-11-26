import { useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import api from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import Footer from '../common/Footer';

/**
 * Invite-link landing page.
 *
 * Joining is deliberately NOT automatic: this used to POST the join on mount,
 * so merely opening (or being redirected / pre-fetched to) an invite URL while
 * signed in silently added the account to that workspace. The user now has to
 * press "Join" — and can see which account will be joined before doing so.
 */
function JoinWorkspace() {
  const { inviteCode } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const [joining, setJoining] = useState(false);
  const [error, setError] = useState('');

  const handleJoin = async () => {
    if (joining) return;
    setJoining(true);
    setError('');
    try {
      const workspace = await api.joinWorkspace(inviteCode);
      navigate(`/workspace/${workspace.id}`);
    } catch (err) {
      setError(err.message || 'Unable to join this workspace');
      setJoining(false);
    }
  };

  return (
    <div data-dark-surface className="min-h-screen bg-gray-950 flex flex-col">
      <div className="flex-1 flex items-center justify-center p-4">
        <div className="w-full max-w-md">
          <div className="text-center mb-8">
            <img
              src="/bc_icon_06.png"
              alt="BandChat"
              className="w-20 h-20 mx-auto mb-4 rounded-xl shadow-lg"
            />
            <h1 className="text-3xl font-bold text-white mb-1">BandChat</h1>
          </div>

          <div className="bg-gray-900 rounded-xl p-8 shadow-2xl border border-gray-800 text-center">
            <h2 className="text-2xl font-bold text-white mb-2">
              {error ? 'Unable to Join' : 'Join workspace'}
            </h2>
            {error ? (
              <p role="alert" className="text-gray-400 mb-6">{error}</p>
            ) : (
              <p className="text-gray-400 mb-6">
                You've been invited to join a workspace on BandChat
                {user?.displayName ? <> as <span className="text-gray-200 font-medium">{user.displayName}</span></> : null}.
              </p>
            )}

            <div className="flex flex-col gap-3">
              <button
                type="button"
                onClick={handleJoin}
                disabled={joining}
                aria-busy={joining || undefined}
                className="w-full bg-green-600 hover:bg-green-500 text-white font-medium py-3 rounded-lg transition-colors disabled:opacity-50 disabled:cursor-not-allowed min-h-[44px]"
              >
                {joining ? 'Joining...' : error ? 'Try again' : 'Join workspace'}
              </button>
              <button
                type="button"
                onClick={() => navigate('/')}
                disabled={joining}
                className="w-full text-gray-400 hover:text-white font-medium py-3 rounded-lg transition-colors min-h-[44px]"
              >
                {error ? 'Go to Workspaces' : 'Not now'}
              </button>
            </div>
          </div>
        </div>
      </div>
      <Footer theme="dark" />
    </div>
  );
}

export default JoinWorkspace;
