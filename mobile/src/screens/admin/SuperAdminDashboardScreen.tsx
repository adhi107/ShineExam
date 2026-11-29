import React, { useState, useEffect, useCallback } from "react";
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  RefreshControl,
  TouchableOpacity,
  Modal,
  Alert,
  TextInput,
  ActivityIndicator,
  SafeAreaView,
  KeyboardAvoidingView,
  Platform,
} from "react-native";
import { useAuth } from "../../context/AuthContext";
import { superAdminApi, SuperAdminStats, OrganizationItem } from "../../api/superAdminApi";
import ShineLogo from "../../components/ShineLogo";
import ConfirmDialog from "../../components/ConfirmDialog";

interface SuperAdminDashboardScreenProps {
  onEnterTenantAdmin: (tenantId: string) => void;
}

export const SuperAdminDashboardScreen: React.FC<SuperAdminDashboardScreenProps> = ({
  onEnterTenantAdmin,
}) => {
  const { user, userId, logout, switchActiveTenant } = useAuth();

  const [stats, setStats] = useState<SuperAdminStats>({
    totalOrganizations: 0,
    activeOrganizations: 0,
    totalAdmins: 0,
    totalCandidates: 0,
    totalExams: 0,
    totalAttempts: 0,
    totalViolations: 0,
  });

  const [organizations, setOrganizations] = useState<OrganizationItem[]>([]);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "suspended">("all");
  const [refreshing, setRefreshing] = useState(false);
  const [loading, setLoading] = useState(true);

  // ── Provision / Create Org Modal ──
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [createForm, setCreateForm] = useState({
    name: "",
    tenantId: "",
    brandTitle: "",
    contactEmail: "",
    contactPhone: "",
    allowedMaxCandidates: "1000",
    allowedMaxExams: "50",
  });
  const [isCreating, setIsCreating] = useState(false);

  // ── Edit Org Modal ──
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingOrgId, setEditingOrgId] = useState<string>("");
  const [editForm, setEditForm] = useState({
    name: "",
    brandTitle: "",
    contactEmail: "",
    contactPhone: "",
    primaryColor: "#2563eb",
    status: "active" as "active" | "inactive" | "suspended",
  });
  const [isUpdating, setIsUpdating] = useState(false);

  // ── Universal Confirm Dialog ──
  const [confirmDialog, setConfirmDialog] = useState<{
    visible: boolean;
    title: string;
    message: string;
    confirmText?: string;
    confirmVariant?: "primary" | "danger";
    onConfirm: () => void;
  } | null>(null);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await superAdminApi.getDashboardStats();
      if (res.stats) setStats(res.stats);
      if (res.organizations) setOrganizations(res.organizations);
    } catch (e) {
      console.warn("Failed to load super admin stats:", e);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  const onRefresh = async () => {
    setRefreshing(true);
    await loadDashboard();
    setRefreshing(false);
  };

  // ── Create Org ──
  const handleCreateOrganization = async () => {
    if (!createForm.name.trim() || !createForm.tenantId.trim()) {
      Alert.alert("Required", "Please provide both an organization name and a unique tenant ID.");
      return;
    }

    setIsCreating(true);
    try {
      await superAdminApi.createOrganization({
        name: createForm.name.trim(),
        tenantId: createForm.tenantId.trim().toLowerCase().replace(/[^a-z0-9_-]/g, "_"),
        brandTitle: createForm.brandTitle.trim() || createForm.name.trim(),
        contactEmail: createForm.contactEmail.trim(),
        contactPhone: createForm.contactPhone.trim(),
        allowedMaxCandidates: parseInt(createForm.allowedMaxCandidates, 10) || 1000,
        allowedMaxExams: parseInt(createForm.allowedMaxExams, 10) || 50,
        status: "active",
      });
      setShowCreateModal(false);
      setCreateForm({
        name: "",
        tenantId: "",
        brandTitle: "",
        contactEmail: "",
        contactPhone: "",
        allowedMaxCandidates: "1000",
        allowedMaxExams: "50",
      });
      Alert.alert("Success", "Organization provisioned successfully.");
      await loadDashboard();
    } catch (e: any) {
      Alert.alert("Creation Error", e?.message || "Failed to create organization.");
    } finally {
      setIsCreating(false);
    }
  };

  // ── Open Edit Org ──
  const openEditOrg = (org: OrganizationItem) => {
    setEditingOrgId(org.id || org.tenantId);
    setEditForm({
      name: org.name || "",
      brandTitle: org.brandTitle || org.name || "",
      contactEmail: org.contactEmail || "",
      contactPhone: org.contactPhone || "",
      primaryColor: org.primaryColor || "#2563eb",
      status: org.status || "active",
    });
    setShowEditModal(true);
  };

  // ── Save Edit Org ──
  const handleUpdateOrganization = async () => {
    if (!editForm.name.trim()) {
      Alert.alert("Required", "Please enter organization name.");
      return;
    }

    setIsUpdating(true);
    try {
      await superAdminApi.updateOrganization(editingOrgId, {
        name: editForm.name.trim(),
        brandTitle: editForm.brandTitle.trim(),
        contactEmail: editForm.contactEmail.trim(),
        contactPhone: editForm.contactPhone.trim(),
        primaryColor: editForm.primaryColor.trim(),
        status: editForm.status,
      });
      setShowEditModal(false);
      Alert.alert("Updated", "Organization details updated.");
      await loadDashboard();
    } catch (e: any) {
      Alert.alert("Update Error", e?.message || "Failed to update organization.");
    } finally {
      setIsUpdating(false);
    }
  };

  // ── Toggle Org Status (Suspend / Activate) ──
  const handleToggleOrgStatus = (org: OrganizationItem) => {
    const isCurrentlyActive = org.status === "active";
    const nextStatus = isCurrentlyActive ? "suspended" : "active";
    const actionLabel = isCurrentlyActive ? "Suspend" : "Activate";

    setConfirmDialog({
      visible: true,
      title: `${actionLabel} Organization?`,
      message: isCurrentlyActive
        ? `Suspending "${org.name}" (${org.tenantId}) will immediately prevent all candidates and admins of this tenant from signing in. Proceed?`
        : `Re-activating "${org.name}" (${org.tenantId}) will restore portal and exam access for all enrolled candidates. Proceed?`,
      confirmText: `Yes, ${actionLabel}`,
      confirmVariant: isCurrentlyActive ? "danger" : "primary",
      onConfirm: async () => {
        try {
          await superAdminApi.updateOrganization(org.id, { status: nextStatus });
          Alert.alert("Updated", `Organization is now ${nextStatus}.`);
          await loadDashboard();
        } catch (e: any) {
          Alert.alert("Error", e?.message || `Failed to ${actionLabel.toLowerCase()} organization.`);
        } finally {
          setConfirmDialog(null);
        }
      },
    });
  };

  // ── Delete Org ──
  const handleDeleteOrganization = (org: OrganizationItem) => {
    setConfirmDialog({
      visible: true,
      title: `Delete Organization: ${org.name}?`,
      message: `WARNING: Permanently deleting "${org.name}" (${org.tenantId}) will erase all associated candidates, exams, question banks, and audit logs. This action cannot be undone.`,
      confirmText: "Yes, Permanently Delete",
      confirmVariant: "danger",
      onConfirm: async () => {
        try {
          await superAdminApi.deleteOrganization(org.id || org.tenantId);
          Alert.alert("Deleted", `Organization "${org.name}" has been deleted.`);
          await loadDashboard();
        } catch (e: any) {
          Alert.alert("Error", e?.message || "Could not delete organization.");
        } finally {
          setConfirmDialog(null);
        }
      },
    });
  };

  // Filtered organizations list
  const filteredOrgs = organizations.filter((o) => {
    const matchesSearch =
      o.name.toLowerCase().includes(search.toLowerCase()) ||
      o.tenantId.toLowerCase().includes(search.toLowerCase()) ||
      (o.contactEmail || "").toLowerCase().includes(search.toLowerCase());

    if (!matchesSearch) return false;
    if (statusFilter === "active") return o.status === "active";
    if (statusFilter === "suspended") return o.status === "suspended";
    return true;
  });

  return (
    <SafeAreaView style={styles.safeArea}>
      <View style={styles.container}>
        {/* Header Bar */}
        <View style={styles.header}>
          <View style={styles.headerLeft}>
            <ShineLogo size="sm" inverse />
            <View style={styles.superBadge}>
              <Text style={styles.superBadgeText}>SUPER ADMIN</Text>
            </View>
          </View>
          <TouchableOpacity style={styles.signOutBtn} onPress={logout}>
            <Text style={styles.signOutText}>Sign Out</Text>
          </TouchableOpacity>
        </View>

        <ScrollView
          contentContainerStyle={styles.content}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={onRefresh} />}
        >
          {/* Hero Banner */}
          <View style={styles.heroCard}>
            <Text style={styles.heroEyebrow}>GLOBAL MULTI-TENANT GOVERNANCE</Text>
            <Text style={styles.heroTitle}>Super Admin Master Console</Text>
            <Text style={styles.heroSubtitle}>
              Oversee institutions, provision isolated tenant workspaces, and monitor global examination integrity.
            </Text>
          </View>

          {/* Platform Metrics Grid */}
          <Text style={styles.sectionHeading}>GLOBAL PLATFORM METRICS</Text>
          <View style={styles.statsGrid}>
            <View style={styles.statCard}>
              <Text style={styles.statIcon}>🏢</Text>
              <Text style={styles.statVal}>{stats.totalOrganizations}</Text>
              <Text style={styles.statLbl}>Institutions</Text>
              <Text style={styles.statSubLbl}>{stats.activeOrganizations} active</Text>
            </View>

            <View style={styles.statCard}>
              <Text style={styles.statIcon}>👤</Text>
              <Text style={styles.statVal}>{stats.totalAdmins}</Text>
              <Text style={styles.statLbl}>Org Admins</Text>
              <Text style={styles.statSubLbl}>Provisioned</Text>
            </View>

            <View style={styles.statCard}>
              <Text style={styles.statIcon}>🎓</Text>
              <Text style={styles.statVal}>{stats.totalCandidates}</Text>
              <Text style={styles.statLbl}>Students</Text>
              <Text style={styles.statSubLbl}>Enrolled</Text>
            </View>

            <View style={styles.statCard}>
              <Text style={styles.statIcon}>📝</Text>
              <Text style={styles.statVal}>{stats.totalExams}</Text>
              <Text style={styles.statLbl}>Exam Papers</Text>
              <Text style={styles.statSubLbl}>Published</Text>
            </View>

            <View style={styles.statCard}>
              <Text style={styles.statIcon}>📊</Text>
              <Text style={styles.statVal}>{stats.totalAttempts}</Text>
              <Text style={styles.statLbl}>Attempts</Text>
              <Text style={styles.statSubLbl}>Evaluated</Text>
            </View>

            <View style={styles.statCard}>
              <Text style={styles.statIcon}>🚨</Text>
              <Text style={styles.statVal}>{stats.totalViolations}</Text>
              <Text style={styles.statLbl}>Violations</Text>
              <Text style={styles.statSubLbl}>Proctor Blocks</Text>
            </View>
          </View>

          {/* Section Header & Provision Button */}
          <View style={styles.orgHeaderRow}>
            <Text style={styles.sectionHeading}>MANAGED INSTITUTIONS ({organizations.length})</Text>
            <TouchableOpacity
              style={styles.addTenantBtn}
              onPress={() => setShowCreateModal(true)}
              activeOpacity={0.85}
            >
              <Text style={styles.addTenantBtnText}>+ Provision Tenant</Text>
            </TouchableOpacity>
          </View>

          {/* Search Box */}
          <View style={styles.searchBar}>
            <TextInput
              style={styles.searchInput}
              placeholder="Search by institution name, tenant ID, email..."
              placeholderTextColor="#94a3b8"
              value={search}
              onChangeText={setSearch}
            />
          </View>

          {/* Filter Pills */}
          <View style={styles.filterRow}>
            <TouchableOpacity
              style={[styles.filterPill, statusFilter === "all" && styles.filterPillActive]}
              onPress={() => setStatusFilter("all")}
            >
              <Text
                style={[
                  styles.filterPillText,
                  statusFilter === "all" && styles.filterPillTextActive,
                ]}
              >
                All ({organizations.length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.filterPill, statusFilter === "active" && styles.filterPillActive]}
              onPress={() => setStatusFilter("active")}
            >
              <Text
                style={[
                  styles.filterPillText,
                  statusFilter === "active" && styles.filterPillTextActive,
                ]}
              >
                Active ({organizations.filter((o) => o.status === "active").length})
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={[styles.filterPill, statusFilter === "suspended" && styles.filterPillActive]}
              onPress={() => setStatusFilter("suspended")}
            >
              <Text
                style={[
                  styles.filterPillText,
                  statusFilter === "suspended" && styles.filterPillTextActive,
                ]}
              >
                Suspended ({organizations.filter((o) => o.status === "suspended").length})
              </Text>
            </TouchableOpacity>
          </View>

          {/* Organization Cards List */}
          {loading ? (
            <View style={styles.loadingBox}>
              <ActivityIndicator size="large" color="#2563eb" />
              <Text style={styles.loadingText}>Loading multi-tenant workspaces...</Text>
            </View>
          ) : filteredOrgs.length === 0 ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyIcon}>🏢</Text>
              <Text style={styles.emptyTitle}>No Organizations Found</Text>
              <Text style={styles.emptySubtitle}>
                {search ? "No organizations match your query." : "Provision your first institution tenant."}
              </Text>
            </View>
          ) : (
            filteredOrgs.map((org) => {
              const isActive = org.status === "active";
              return (
                <View key={org.id || org.tenantId} style={styles.orgCard}>
                  {/* Card Header */}
                  <View style={styles.orgCardHeader}>
                    <View style={styles.tenantSlugBadge}>
                      <Text style={styles.tenantSlugText}>ID: {org.tenantId}</Text>
                    </View>
                    <View
                      style={[
                        styles.statusBadge,
                        isActive ? styles.statusBadgeActive : styles.statusBadgeSuspended,
                      ]}
                    >
                      <Text
                        style={[
                          styles.statusBadgeText,
                          isActive ? styles.statusBadgeTextActive : styles.statusBadgeTextSuspended,
                        ]}
                      >
                        {org.status.toUpperCase()}
                      </Text>
                    </View>
                  </View>

                  {/* Name & Title */}
                  <Text style={styles.orgName}>{org.name}</Text>
                  {org.brandTitle && org.brandTitle !== org.name ? (
                    <Text style={styles.brandTitleText}>{org.brandTitle}</Text>
                  ) : null}

                  {org.contactEmail ? (
                    <Text style={styles.orgMetaRow}>✉️ {org.contactEmail}</Text>
                  ) : null}
                  {org.contactPhone ? (
                    <Text style={styles.orgMetaRow}>📞 {org.contactPhone}</Text>
                  ) : null}

                  {/* Metric Chips */}
                  <View style={styles.orgStatsGrid}>
                    <View style={styles.orgStatChip}>
                      <Text style={styles.orgStatChipVal}>{org.adminsCount || 0}</Text>
                      <Text style={styles.orgStatChipLbl}>Admins</Text>
                    </View>
                    <View style={styles.orgStatChip}>
                      <Text style={styles.orgStatChipVal}>{org.candidatesCount || 0}</Text>
                      <Text style={styles.orgStatChipLbl}>Students</Text>
                    </View>
                    <View style={styles.orgStatChip}>
                      <Text style={styles.orgStatChipVal}>{org.examsCount || 0}</Text>
                      <Text style={styles.orgStatChipLbl}>Exams</Text>
                    </View>
                  </View>

                  {/* Action Buttons Row */}
                  <View style={styles.orgActionRow}>
                    <TouchableOpacity
                      style={styles.enterPortalBtn}
                      activeOpacity={0.85}
                      onPress={async () => {
                        await switchActiveTenant(org.tenantId);
                        onEnterTenantAdmin(org.tenantId);
                      }}
                    >
                      <Text style={styles.enterPortalBtnText}>Enter Portal →</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={styles.iconActionBtn}
                      onPress={() => openEditOrg(org)}
                    >
                      <Text style={styles.iconActionText}>✏️</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[
                        styles.iconActionBtn,
                        isActive ? styles.iconActionBtnWarn : styles.iconActionBtnSuccess,
                      ]}
                      onPress={() => handleToggleOrgStatus(org)}
                    >
                      <Text style={styles.iconActionText}>{isActive ? "🚫" : "🔓"}</Text>
                    </TouchableOpacity>

                    <TouchableOpacity
                      style={[styles.iconActionBtn, styles.iconActionBtnDanger]}
                      onPress={() => handleDeleteOrganization(org)}
                    >
                      <Text style={styles.iconActionText}>🗑️</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          )}
        </ScrollView>

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* PROVISION NEW ORGANIZATION MODAL */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        <Modal
          visible={showCreateModal}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowCreateModal(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={styles.modalOverlay}
          >
            <View style={styles.modalCard}>
              <View style={styles.modalCardHeader}>
                <Text style={styles.modalCardTitle}>🏢 Provision New Tenant</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setShowCreateModal(false)}
                >
                  <Text style={styles.modalCloseText}>✕</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScrollBody} showsVerticalScrollIndicator={false}>
                <Text style={styles.inputLabel}>Institution / Organization Name *</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="e.g. Apex Study Circle"
                  value={createForm.name}
                  onChangeText={(text) => {
                    setCreateForm((f) => ({
                      ...f,
                      name: text,
                      tenantId: f.tenantId ? f.tenantId : text.toLowerCase().replace(/[^a-z0-9]/g, "_"),
                      brandTitle: f.brandTitle ? f.brandTitle : text,
                    }));
                  }}
                />

                <Text style={styles.inputLabel}>Tenant Slug / Identifier * (URL-safe)</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="e.g. apex_study"
                  autoCapitalize="none"
                  value={createForm.tenantId}
                  onChangeText={(text) => setCreateForm((f) => ({ ...f, tenantId: text }))}
                />

                <Text style={styles.inputLabel}>Brand Display Title</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="e.g. Apex Study Circle Online Portal"
                  value={createForm.brandTitle}
                  onChangeText={(text) => setCreateForm((f) => ({ ...f, brandTitle: text }))}
                />

                <Text style={styles.inputLabel}>Contact Email</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="admin@institution.edu"
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={createForm.contactEmail}
                  onChangeText={(text) => setCreateForm((f) => ({ ...f, contactEmail: text }))}
                />

                <Text style={styles.inputLabel}>Contact Phone</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="+91 98765 43210"
                  keyboardType="phone-pad"
                  value={createForm.contactPhone}
                  onChangeText={(text) => setCreateForm((f) => ({ ...f, contactPhone: text }))}
                />

                <View style={styles.quotaRow}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.inputLabel}>Max Students</Text>
                    <TextInput
                      style={styles.formInput}
                      placeholder="1000"
                      keyboardType="numeric"
                      value={createForm.allowedMaxCandidates}
                      onChangeText={(text) => setCreateForm((f) => ({ ...f, allowedMaxCandidates: text }))}
                    />
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.inputLabel}>Max Exams</Text>
                    <TextInput
                      style={styles.formInput}
                      placeholder="50"
                      keyboardType="numeric"
                      value={createForm.allowedMaxExams}
                      onChangeText={(text) => setCreateForm((f) => ({ ...f, allowedMaxExams: text }))}
                    />
                  </View>
                </View>
              </ScrollView>

              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={styles.modalCancelBtn}
                  onPress={() => setShowCreateModal(false)}
                  disabled={isCreating}
                >
                  <Text style={styles.modalCancelBtnText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.modalSubmitBtn}
                  onPress={handleCreateOrganization}
                  disabled={isCreating}
                >
                  {isCreating ? (
                    <ActivityIndicator color="#ffffff" size="small" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Create Workspace</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* ════════════════════════════════════════════════════════════════════ */}
        {/* EDIT ORGANIZATION MODAL */}
        {/* ════════════════════════════════════════════════════════════════════ */}
        <Modal
          visible={showEditModal}
          transparent={true}
          animationType="slide"
          onRequestClose={() => setShowEditModal(false)}
        >
          <KeyboardAvoidingView
            behavior={Platform.OS === "ios" ? "padding" : "height"}
            style={styles.modalOverlay}
          >
            <View style={styles.modalCard}>
              <View style={styles.modalCardHeader}>
                <Text style={styles.modalCardTitle}>✏️ Edit Organization</Text>
                <TouchableOpacity
                  style={styles.modalCloseBtn}
                  onPress={() => setShowEditModal(false)}
                >
                  <Text style={styles.modalCloseText}>✕</Text>
                </TouchableOpacity>
              </View>

              <ScrollView style={styles.modalScrollBody} showsVerticalScrollIndicator={false}>
                <Text style={styles.inputLabel}>Organization Name *</Text>
                <TextInput
                  style={styles.formInput}
                  value={editForm.name}
                  onChangeText={(text) => setEditForm((f) => ({ ...f, name: text }))}
                />

                <Text style={styles.inputLabel}>Brand Display Title</Text>
                <TextInput
                  style={styles.formInput}
                  value={editForm.brandTitle}
                  onChangeText={(text) => setEditForm((f) => ({ ...f, brandTitle: text }))}
                />

                <Text style={styles.inputLabel}>Contact Email</Text>
                <TextInput
                  style={styles.formInput}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  value={editForm.contactEmail}
                  onChangeText={(text) => setEditForm((f) => ({ ...f, contactEmail: text }))}
                />

                <Text style={styles.inputLabel}>Contact Phone</Text>
                <TextInput
                  style={styles.formInput}
                  keyboardType="phone-pad"
                  value={editForm.contactPhone}
                  onChangeText={(text) => setEditForm((f) => ({ ...f, contactPhone: text }))}
                />

                <Text style={styles.inputLabel}>Primary Brand Hex Color</Text>
                <TextInput
                  style={styles.formInput}
                  placeholder="#2563eb"
                  value={editForm.primaryColor}
                  onChangeText={(text) => setEditForm((f) => ({ ...f, primaryColor: text }))}
                />
              </ScrollView>

              <View style={styles.modalFooter}>
                <TouchableOpacity
                  style={styles.modalCancelBtn}
                  onPress={() => setShowEditModal(false)}
                  disabled={isUpdating}
                >
                  <Text style={styles.modalCancelBtnText}>Cancel</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={styles.modalSubmitBtn}
                  onPress={handleUpdateOrganization}
                  disabled={isUpdating}
                >
                  {isUpdating ? (
                    <ActivityIndicator color="#ffffff" size="small" />
                  ) : (
                    <Text style={styles.modalSubmitBtnText}>Save Changes</Text>
                  )}
                </TouchableOpacity>
              </View>
            </View>
          </KeyboardAvoidingView>
        </Modal>

        {/* Universal Confirm Dialog */}
        {confirmDialog && (
          <ConfirmDialog
            visible={confirmDialog.visible}
            title={confirmDialog.title}
            message={confirmDialog.message}
            confirmText={confirmDialog.confirmText}
            confirmVariant={confirmDialog.confirmVariant}
            onConfirm={confirmDialog.onConfirm}
            onCancel={() => setConfirmDialog(null)}
          />
        )}
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  safeArea: {
    flex: 1,
    backgroundColor: "#081226",
  },
  container: {
    flex: 1,
    backgroundColor: "#f8fafc",
  },
  header: {
    backgroundColor: "#081226",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 14,
  },
  headerLeft: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
  },
  superBadge: {
    backgroundColor: "#7c3aed",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  superBadgeText: {
    fontSize: 10,
    fontWeight: "900",
    color: "#ffffff",
    letterSpacing: 0.8,
  },
  signOutBtn: {
    backgroundColor: "#4c1d24",
    borderWidth: 1,
    borderColor: "#991b1b",
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  signOutText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#ffffff",
  },
  content: {
    padding: 16,
    paddingBottom: 40,
  },
  heroCard: {
    backgroundColor: "#090e1a",
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
    borderWidth: 1,
    borderColor: "#1e293b",
  },
  heroEyebrow: {
    fontSize: 10,
    fontWeight: "900",
    color: "#38bdf8",
    letterSpacing: 1.2,
    marginBottom: 4,
  },
  heroTitle: {
    fontSize: 19,
    fontWeight: "900",
    color: "#ffffff",
    marginBottom: 4,
  },
  heroSubtitle: {
    fontSize: 12,
    color: "#94a3b8",
    lineHeight: 18,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: "900",
    color: "#64748b",
    letterSpacing: 0.8,
    marginBottom: 10,
  },
  statsGrid: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 20,
  },
  statCard: {
    width: "31%",
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: "center",
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 2,
    elevation: 1,
  },
  statIcon: {
    fontSize: 20,
    marginBottom: 2,
  },
  statVal: {
    fontSize: 18,
    fontWeight: "900",
    color: "#0f172a",
    marginBottom: 2,
  },
  statLbl: {
    fontSize: 11,
    color: "#334155",
    fontWeight: "700",
  },
  statSubLbl: {
    fontSize: 9,
    color: "#94a3b8",
    fontWeight: "600",
  },
  orgHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 10,
  },
  addTenantBtn: {
    backgroundColor: "#2563eb",
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 8,
  },
  addTenantBtnText: {
    color: "#ffffff",
    fontSize: 12,
    fontWeight: "800",
  },
  searchBar: {
    marginBottom: 10,
  },
  searchInput: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
    fontSize: 13,
    color: "#0f172a",
  },
  filterRow: {
    flexDirection: "row",
    gap: 8,
    marginBottom: 14,
  },
  filterPill: {
    paddingVertical: 5,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: "#e2e8f0",
  },
  filterPillActive: {
    backgroundColor: "#2563eb",
  },
  filterPillText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#475569",
  },
  filterPillTextActive: {
    color: "#ffffff",
  },
  loadingBox: {
    padding: 32,
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    marginTop: 10,
    fontSize: 13,
    color: "#64748b",
    fontWeight: "600",
  },
  emptyCard: {
    backgroundColor: "#ffffff",
    borderRadius: 14,
    borderWidth: 1,
    borderColor: "#e2e8f0",
    padding: 32,
    alignItems: "center",
  },
  emptyIcon: {
    fontSize: 36,
    marginBottom: 8,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 4,
  },
  emptySubtitle: {
    fontSize: 12,
    color: "#64748b",
    textAlign: "center",
  },
  orgCard: {
    backgroundColor: "#ffffff",
    borderWidth: 1,
    borderColor: "#e2e8f0",
    borderRadius: 14,
    padding: 14,
    marginBottom: 12,
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  orgCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 6,
  },
  tenantSlugBadge: {
    backgroundColor: "#f1f5f9",
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tenantSlugText: {
    fontSize: 11,
    fontWeight: "800",
    color: "#475569",
  },
  statusBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  statusBadgeActive: {
    backgroundColor: "#dcfce7",
  },
  statusBadgeSuspended: {
    backgroundColor: "#fee2e2",
  },
  statusBadgeText: {
    fontSize: 10,
    fontWeight: "900",
  },
  statusBadgeTextActive: {
    color: "#15803d",
  },
  statusBadgeTextSuspended: {
    color: "#dc2626",
  },
  orgName: {
    fontSize: 16,
    fontWeight: "800",
    color: "#0f172a",
    marginBottom: 2,
  },
  brandTitleText: {
    fontSize: 12,
    color: "#64748b",
    fontWeight: "600",
    marginBottom: 6,
  },
  orgMetaRow: {
    fontSize: 12,
    color: "#64748b",
    marginBottom: 2,
  },
  orgStatsGrid: {
    flexDirection: "row",
    gap: 8,
    marginTop: 10,
    marginBottom: 12,
    paddingVertical: 8,
    paddingHorizontal: 10,
    backgroundColor: "#f8fafc",
    borderRadius: 8,
  },
  orgStatChip: {
    flex: 1,
    alignItems: "center",
  },
  orgStatChipVal: {
    fontSize: 14,
    fontWeight: "800",
    color: "#0f172a",
  },
  orgStatChipLbl: {
    fontSize: 10,
    color: "#64748b",
    fontWeight: "600",
  },
  orgActionRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  enterPortalBtn: {
    flex: 1,
    backgroundColor: "#2563eb",
    paddingVertical: 9,
    borderRadius: 8,
    alignItems: "center",
    justifyContent: "center",
  },
  enterPortalBtnText: {
    color: "#ffffff",
    fontSize: 13,
    fontWeight: "800",
  },
  iconActionBtn: {
    width: 36,
    height: 36,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  iconActionBtnWarn: {
    backgroundColor: "#fef3c7",
  },
  iconActionBtnSuccess: {
    backgroundColor: "#dcfce7",
  },
  iconActionBtnDanger: {
    backgroundColor: "#fef2f2",
  },
  iconActionText: {
    fontSize: 15,
  },
  modalOverlay: {
    flex: 1,
    backgroundColor: "rgba(15, 23, 42, 0.7)",
    justifyContent: "flex-end",
  },
  modalCard: {
    backgroundColor: "#ffffff",
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: "88%",
    paddingBottom: 24,
  },
  modalCardHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingHorizontal: 20,
    paddingVertical: 16,
    borderBottomWidth: 1,
    borderBottomColor: "#f1f5f9",
  },
  modalCardTitle: {
    fontSize: 17,
    fontWeight: "800",
    color: "#0f172a",
  },
  modalCloseBtn: {
    width: 32,
    height: 32,
    borderRadius: 8,
    backgroundColor: "#f1f5f9",
    alignItems: "center",
    justifyContent: "center",
  },
  modalCloseText: {
    fontSize: 16,
    fontWeight: "800",
    color: "#64748b",
  },
  modalScrollBody: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 20,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: "800",
    color: "#334155",
    marginTop: 10,
    marginBottom: 5,
  },
  formInput: {
    backgroundColor: "#f8fafc",
    borderWidth: 1,
    borderColor: "#cbd5e1",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: "#0f172a",
  },
  quotaRow: {
    flexDirection: "row",
    gap: 12,
  },
  modalFooter: {
    flexDirection: "row",
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#f1f5f9",
  },
  modalCancelBtn: {
    flex: 1,
    backgroundColor: "#f1f5f9",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  modalCancelBtnText: {
    fontSize: 14,
    fontWeight: "700",
    color: "#475569",
  },
  modalSubmitBtn: {
    flex: 2,
    backgroundColor: "#2563eb",
    paddingVertical: 12,
    borderRadius: 10,
    alignItems: "center",
  },
  modalSubmitBtnText: {
    fontSize: 14,
    fontWeight: "800",
    color: "#ffffff",
  },
});

export default SuperAdminDashboardScreen;
