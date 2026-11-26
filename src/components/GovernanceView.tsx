import { useEffect, useState } from 'react';
import { AlertTriangle, Check, Lock, Shield, X } from 'lucide-react';
import {
  claimAdminPasscodeApi,
  fetchAdminOverview,
  fetchPublicGovernance,
  loginAdminApi,
  proposeConfigChangeApi,
  reviewConfigChangeApi,
  updateGovernanceContactsApi,
} from '../api';
import type {
  ActivityRecord,
  CentralConfig,
  PendingConfigChange,
  PilotUsageSummary,
} from '../types';
import { StatusBadge } from './StatusBadge';

interface GovernanceViewProps {
  adminToken: string | null;
  onAdminAuthenticated: (token: string) => void;
  onAdminSignOut: () => void;
}

export function GovernanceView({
  adminToken,
  onAdminAuthenticated,
  onAdminSignOut,
}: GovernanceViewProps) {
  const [publicInfo, setPublicInfo] = useState<{
    modelName: string;
    modelDisplayName: string;
    maxRetries: number;
    clientOwner: string;
    h9loopSupport: string;
    lastUpdatedAt: string;
    lastApprovedBy: string;
    usage: PilotUsageSummary;
    adminStatus: { hasEnvPasscode: boolean; isClaimed: boolean; needsClaim: boolean };
  } | null>(null);

  const [passcodeInput, setPasscodeInput] = useState('');
  const [authError, setAuthError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const [adminData, setAdminData] = useState<{
    config: CentralConfig;
    pendingChanges: PendingConfigChange[];
    activityLogs: ActivityRecord[];
    usage: PilotUsageSummary;
  } | null>(null);

  // Proposal form state
  const [proposedModel, setProposedModel] = useState<'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'>(
    'gemini-4-hydrogen'
  );
  const [proposedPrompt, setProposedPrompt] = useState('');
  const [proposalReason, setProposalReason] = useState('');
  const [clientOwnerInput, setClientOwnerInput] = useState('');
  const [h9loopInput, setH9loopInput] = useState('');
  const [logFilter, setLogFilter] = useState<'ALL' | 'DONE' | 'NEEDS HUMAN' | 'ERROR'>('ALL');
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  async function refreshPublic() {
    const data = await fetchPublicGovernance();
    setPublicInfo(data);
  }

  async function refreshAdmin(token: string) {
    const data = await fetchAdminOverview(token);
    setAdminData(data);
    setProposedModel(
      data.config.modelName === 'gemini-3.1-flash-lite'
        ? 'gemini-3.1-flash-lite'
        : 'gemini-4-hydrogen'
    );
    setProposedPrompt(data.config.systemPrompt);
    setClientOwnerInput(data.config.clientOwner);
    setH9loopInput(data.config.h9loopSupport);
  }

  useEffect(() => {
    refreshPublic().catch(() => {});
  }, []);

  useEffect(() => {
    if (adminToken) {
      refreshAdmin(adminToken).catch(() => {
        onAdminSignOut();
      });
    } else {
      setAdminData(null);
    }
  }, [adminToken]);

  async function handleAdminAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthError(null);
    setLoading(true);
    try {
      const res = publicInfo?.adminStatus.needsClaim
        ? await claimAdminPasscodeApi(passcodeInput)
        : await loginAdminApi(passcodeInput);
      setPasscodeInput('');
      onAdminAuthenticated(res.token);
      await refreshPublic();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  async function handleProposeConfig(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken) return;
    setActionMsg(null);
    const res = await proposeConfigChangeApi(adminToken, {
      proposedModelName: proposedModel,
      proposedSystemPrompt: proposedPrompt,
      reason: proposalReason,
    });
    setProposalReason('');
    setActionMsg(`Change proposal ${res.change.changeId} submitted for Project Administrator approval.`);
    await refreshAdmin(adminToken);
  }

  async function handleReviewDecision(changeId: string, decision: 'APPROVED' | 'REJECTED') {
    if (!adminToken) return;
    setActionMsg(null);
    const res = await reviewConfigChangeApi(adminToken, { changeId, decision });
    setActionMsg(`Proposal ${res.change.changeId} marked as ${decision}.`);
    await refreshAdmin(adminToken);
    await refreshPublic();
  }

  async function handleSaveContacts(e: React.FormEvent) {
    e.preventDefault();
    if (!adminToken) return;
    await updateGovernanceContactsApi(adminToken, {
      clientOwner: clientOwnerInput,
      h9loopSupport: h9loopInput,
    });
    setActionMsg('Owner and H9loop support assignments updated.');
    await refreshAdmin(adminToken);
    await refreshPublic();
  }

  const usage = adminData?.usage || publicInfo?.usage;
  const filteredLogs = (adminData?.activityLogs || []).filter((l) =>
    logFilter === 'ALL' ? true : l.finalStatus === logFilter
  );

  return (
    <div className="max-w-7xl mx-auto px-6 py-8 space-y-8">
      {/* Pilot Monitoring & Budget Alert Banner */}
      {usage?.budgetAlertTriggered && (
        <div
          className="flex items-start gap-3 p-4 bg-amber-50 border border-amber-300 rounded-xl text-amber-900"
          role="alert"
        >
          <AlertTriangle className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" aria-hidden="true" />
          <div className="text-xs space-y-1">
            <p className="font-semibold">
              Pilot Monthly Budget Alert: Usage reached {usage.usagePercentage}% (Threshold:{' '}
              {usage.budgetAlertThresholdPercent}%)
            </p>
            <p>
              Notify Project Owner ({publicInfo?.clientOwner}) and H9loop Support (
              {publicInfo?.h9loopSupport}).
            </p>
          </div>
        </div>
      )}

      {/* Governance & Monitoring Summary */}
      <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-200 pb-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs text-slate-500">
              <Shield className="w-3.5 h-3.5 text-blue-700" aria-hidden="true" />
              <span>Central AI Configuration &amp; Operations</span>
              <span aria-hidden="true">·</span>
              <span>Pilot Monitoring</span>
            </div>
            <h1 className="font-display text-2xl font-semibold text-slate-900">
              StudyMate Governance, Approvals &amp; Activity Records
            </h1>
          </div>
          {adminToken && (
            <button
              type="button"
              onClick={onAdminSignOut}
              className="px-3.5 py-2 text-xs font-medium text-slate-700 border border-slate-200 hover:border-slate-300 rounded-lg"
            >
              Lock Admin Console
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
            <p className="text-xs text-slate-500">Central AI Model</p>
            <p className="text-sm font-mono font-semibold text-slate-900">
              {publicInfo?.modelName || 'gemini-4-hydrogen'}
            </p>
            <p className="text-[11px] text-slate-500">
              {publicInfo?.modelDisplayName || 'Free Pilot Tier'}
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
            <p className="text-xs text-slate-500">Avg Response Time</p>
            <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {usage ? `${(usage.avgResponseTimeMs / 1000).toFixed(2)}s` : '—'}
            </p>
            <p className="text-[11px] text-slate-500">Target: under 10s</p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
            <p className="text-xs text-slate-500">Pilot Monthly Spend</p>
            <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
              ${usage ? usage.monthlyEstimatedCostUsd.toFixed(2) : '0.00'}
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              Free pilot · {usage?.usagePercentage ?? 0}% of monthly token quota
            </p>
          </div>

          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg space-y-1">
            <p className="text-xs text-slate-500">Logged Agent Runs</p>
            <p className="font-mono text-xl font-semibold text-slate-900 tabular-nums">
              {usage?.totalRunCount ?? 0}
            </p>
            <p className="text-[11px] text-slate-500 tabular-nums">
              {usage?.doneCount ?? 0} DONE · {usage?.errorCount ?? 0} ERROR
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs text-slate-600 pt-1">
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="font-semibold text-slate-900">Client Owner: </span>
            <span>{publicInfo?.clientOwner || 'Unassigned'}</span>
          </div>
          <div className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg">
            <span className="font-semibold text-slate-900">H9loop Support: </span>
            <span>{publicInfo?.h9loopSupport || 'Unassigned'}</span>
          </div>
        </div>
      </section>

      {/* Admin Gate or Full Governance Controls */}
      {!adminToken ? (
        <section className="bg-white border border-slate-200 rounded-xl p-8 max-w-lg mx-auto space-y-5">
          <div className="flex items-center gap-2.5">
            <Lock className="w-5 h-5 text-blue-700" aria-hidden="true" />
            <h2 className="font-display text-lg font-semibold text-slate-900">
              {publicInfo?.adminStatus.needsClaim
                ? 'First-Run Project Administrator Setup'
                : 'Project Administrator Sign-In'}
            </h2>
          </div>
          <p className="text-xs text-slate-600 leading-relaxed">
            {publicInfo?.adminStatus.needsClaim
              ? 'No administrator passcode has been configured yet. Claim this workspace by setting an administrator passcode (min 8 characters) to approve AI model/prompt changes and audit 12-field activity records.'
              : 'Enter the Project Administrator passcode to review pending system prompt / AI model approvals and inspect 12-field activity records.'}
          </p>

          {authError && (
            <div className="p-3 text-xs text-red-800 bg-red-50 border border-red-200 rounded-lg">
              {authError}
            </div>
          )}

          <form onSubmit={handleAdminAuthSubmit} className="space-y-4">
            <div>
              <label
                htmlFor="admin-passcode"
                className="block text-xs font-medium text-slate-700 mb-1.5"
              >
                {publicInfo?.adminStatus.needsClaim ? 'Set Administrator Passcode' : 'Administrator Passcode'}
              </label>
              <input
                id="admin-passcode"
                type="password"
                required
                minLength={publicInfo?.adminStatus.needsClaim ? 8 : 1}
                value={passcodeInput}
                onChange={(e) => setPasscodeInput(e.target.value)}
                placeholder="Enter passcode"
                className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
              />
            </div>
            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors"
            >
              {loading
                ? 'Verifying...'
                : publicInfo?.adminStatus.needsClaim
                ? 'Claim Administrator Access'
                : 'Unlock Governance Console'}
            </button>
          </form>
        </section>
      ) : (
        adminData && (
          <div className="space-y-8">
            {actionMsg && (
              <div className="p-3.5 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg">
                {actionMsg}
              </div>
            )}

            {/* Central AI Config Proposal & Approval Queue */}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
              <form
                onSubmit={handleProposeConfig}
                className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4"
              >
                <div className="border-b border-slate-200 pb-3">
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    Propose Central AI Model / Prompt Update
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Changes require explicit Project Administrator approval before going live.
                  </p>
                </div>

                <div>
                  <label
                    htmlFor="proposed-model"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Central AI Model Setting
                  </label>
                  <select
                    id="proposed-model"
                    value={proposedModel}
                    onChange={(e) =>
                      setProposedModel(
                        e.target.value as 'gemini-4-hydrogen' | 'gemini-3.1-flash-lite'
                      )
                    }
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  >
                    <option value="gemini-4-hydrogen">gemini-4-hydrogen (Free Pilot Default)</option>
                    <option value="gemini-3.1-flash-lite">gemini-3.1-flash-lite (Fast Pilot)</option>
                  </select>
                </div>

                <div>
                  <label
                    htmlFor="proposed-prompt"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    System Prompt (Rules R1–R14)
                  </label>
                  <textarea
                    id="proposed-prompt"
                    rows={8}
                    required
                    value={proposedPrompt}
                    onChange={(e) => setProposedPrompt(e.target.value)}
                    className="w-full px-3.5 py-2 text-xs font-mono bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <div>
                  <label
                    htmlFor="proposal-reason"
                    className="block text-xs font-medium text-slate-700 mb-1.5"
                  >
                    Change Justification
                  </label>
                  <input
                    id="proposal-reason"
                    type="text"
                    required
                    value={proposalReason}
                    onChange={(e) => setProposalReason(e.target.value)}
                    placeholder="e.g. Clarify citation format in R4"
                    className="w-full px-3.5 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                  />
                </div>

                <button
                  type="submit"
                  className="px-4 py-2 text-xs font-medium text-white bg-blue-700 hover:bg-blue-800 rounded-lg transition-colors"
                >
                  Submit Proposal for Approval
                </button>
              </form>

              <div className="lg:col-span-6 space-y-6">
                {/* Pending Approvals */}
                <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
                  <h2 className="font-display text-lg font-semibold text-slate-900 border-b border-slate-200 pb-3">
                    Approval Queue
                  </h2>
                  {adminData.pendingChanges.length === 0 ? (
                    <p className="text-xs text-slate-500">No configuration proposals submitted yet.</p>
                  ) : (
                    <div className="space-y-3 max-h-72 overflow-y-auto">
                      {adminData.pendingChanges.map((chg) => (
                        <div
                          key={chg.changeId}
                          className="p-3.5 bg-slate-50 border border-slate-200 rounded-lg space-y-2 text-xs"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-mono font-semibold text-slate-900">
                              {chg.changeId} · {chg.proposedModelName}
                            </span>
                            <span className="font-mono font-medium text-slate-700">
                              {chg.status}
                            </span>
                          </div>
                          <p className="text-slate-600">{chg.reason}</p>
                          {chg.status === 'PENDING' && (
                            <div className="flex items-center gap-2 pt-1">
                              <button
                                type="button"
                                onClick={() => handleReviewDecision(chg.changeId, 'APPROVED')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-white bg-emerald-700 hover:bg-emerald-800 rounded-md"
                              >
                                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Approve</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleReviewDecision(chg.changeId, 'REJECTED')}
                                className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-red-700 bg-white border border-red-200 hover:bg-red-50 rounded-md"
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                                <span>Reject</span>
                              </button>
                            </div>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Owner & H9loop Support Assignment */}
                <form
                  onSubmit={handleSaveContacts}
                  className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
                >
                  <h2 className="font-display text-base font-semibold text-slate-900">
                    Owner &amp; H9loop Support Assignment
                  </h2>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label htmlFor="client-owner" className="block text-xs font-medium text-slate-700 mb-1">
                        Client Owner
                      </label>
                      <input
                        id="client-owner"
                        type="text"
                        value={clientOwnerInput}
                        onChange={(e) => setClientOwnerInput(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                    <div>
                      <label htmlFor="h9loop-support" className="block text-xs font-medium text-slate-700 mb-1">
                        H9loop Support Consultant
                      </label>
                      <input
                        id="h9loop-support"
                        type="text"
                        value={h9loopInput}
                        onChange={(e) => setH9loopInput(e.target.value)}
                        className="w-full px-3 py-2 text-xs bg-white border border-slate-300 rounded-lg"
                      />
                    </div>
                  </div>
                  <button
                    type="submit"
                    className="px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg"
                  >
                    Save Owner &amp; Support Contacts
                  </button>
                </form>
              </div>
            </div>

            {/* 12-Field Activity Records Log Table */}
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
                <div>
                  <h2 className="font-display text-lg font-semibold text-slate-900">
                    Agent Activity Records (12-Field Audit Trail)
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    12-month retention · PII-minimised · Records Run ID, Student ID, Document ID,
                    Model, Duration, Tokens, Cost, Status &amp; Errors
                  </p>
                </div>

                <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg">
                  {(['ALL', 'DONE', 'NEEDS HUMAN', 'ERROR'] as const).map((status) => (
                    <button
                      key={status}
                      type="button"
                      onClick={() => setLogFilter(status)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                        logFilter === status
                          ? 'bg-white text-slate-900 shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {status}
                    </button>
                  ))}
                </div>
              </div>

              {filteredLogs.length === 0 ? (
                <p className="text-xs text-slate-500 py-6 text-center">
                  No agent runs logged matching this filter yet.
                </p>
              ) : (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="py-2.5 px-3 font-medium">Run ID</th>
                        <th className="py-2.5 px-3 font-medium">Student / Doc</th>
                        <th className="py-2.5 px-3 font-medium">Timestamp</th>
                        <th className="py-2.5 px-3 font-medium">Question &amp; Retrieved</th>
                        <th className="py-2.5 px-3 font-medium">Model</th>
                        <th className="py-2.5 px-3 font-medium text-right">Duration</th>
                        <th className="py-2.5 px-3 font-medium text-right">Tokens / Cost</th>
                        <th className="py-2.5 px-3 font-medium">Status</th>
                        <th className="py-2.5 px-3 font-medium">Errors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {filteredLogs.map((log) => (
                        <tr key={log.runId} className="hover:bg-slate-50 align-top">
                          <td className="py-2.5 px-3 font-mono text-slate-900 whitespace-nowrap">
                            {log.runId}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-600 whitespace-nowrap">
                            <div>{log.studentId}</div>
                            <div className="text-[11px] text-slate-400">{log.documentId}</div>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                            {new Date(log.timestamp).toLocaleString()}
                          </td>
                          <td className="py-2.5 px-3 max-w-xs">
                            <p className="text-slate-900 font-medium truncate">
                              {log.studentQuestion}
                            </p>
                            <p className="text-[11px] text-slate-500 truncate mt-0.5">
                              {log.retrievedSections.length} section(s) ·{' '}
                              {log.generatedResponse.slice(0, 70)}
                            </p>
                          </td>
                          <td className="py-2.5 px-3 font-mono text-slate-700 whitespace-nowrap">
                            {log.modelVersion}
                          </td>
                          <td className="py-2.5 px-3 font-mono text-right text-slate-800 tabular-nums whitespace-nowrap">
                            {log.processingDurationMs} ms
                          </td>
                          <td className="py-2.5 px-3 font-mono text-right text-slate-800 tabular-nums whitespace-nowrap">
                            <div>{log.tokenUsage.totalTokens} tok</div>
                            <div className="text-[11px] text-slate-500">
                              ${log.tokenUsage.estimatedCostUsd.toFixed(4)}
                            </div>
                          </td>
                          <td className="py-2.5 px-3 whitespace-nowrap">
                            <StatusBadge status={log.finalStatus} compact />
                          </td>
                          <td className="py-2.5 px-3 text-slate-600 max-w-[180px] truncate">
                            {log.errorsEncountered || '—'}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        )
      )}
    </div>
  );
}
