import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';
import { authenticate, authorize } from '../middleware/auth';
import { asyncHandler } from '../middleware/errorHandler';
import { User } from '../models/User';
import { Notification } from '../models/Notification';
import { audit } from '../services/auditService';
import { logger } from '../utils/logger';
import { serializeUserFields } from '../utils/serializeUser';
import { getInstituteById, testIdFormat } from '../services/instituteService';
import { getTurnstileVerifier } from '../services/turnstileService';
import { isSmsOtpActive } from '../services/smsOtpAdapter';
import { sendNotification } from '../services/notifications/notificationService';

const router: Router = Router();

/**
 * GET /api/users
 * Get user information based on role and permissions
 */
router.get('/', authenticate, asyncHandler(async (req: Request, res: Response) => {
    const userRole = req.user!.role;
    const userId = req.user!.id;

    try {
        // G8: `role` is never literally 'coordinator' (it's a faculty flag,
        // `isCoordinator`) — this was dead code that silently dropped every
        // coordinator into the "own record only" branch below, breaking
        // e.g. PanelsPage's faculty-swap pool for every coordinator. Admin
        // stays cross-institute (GD8); a coordinator is hard-scoped to their
        // own institute, never an explicit query override. G11: view-only
        // joins this branch too (Institute Registry's Users tab), same
        // hard-scoped-to-own-institute treatment as coordinator. M3: so does
        // institute-admin (its own scoped Master-Control user list) — the
        // ternary below already resolves anything non-'admin' to
        // req.user!.instituteId, so no separate branch is needed.
        if (userRole === 'admin' || req.user!.isCoordinator || userRole === 'view-only' || userRole === 'institute-admin') {
            const scopeInstituteId = userRole === 'admin'
                ? (req.query.instituteId as string | undefined)
                : req.user!.instituteId;
            const query: any = scopeInstituteId ? { instituteId: scopeInstituteId } : {};
            const users = await User.find(query)
                .select('-googleId -__v')
                .sort({ createdAt: -1 });

            res.json({
                success: true,
                data: {
                    users,
                    count: users.length,
                    userRole,
                },
            });
        } else {
            // Regular users can only see their own information
            const user = await User.findById(userId)
                .select('-googleId -__v');

            if (!user) {
                return res.status(404).json({
                    success: false,
                    error: {
                        code: 'USER_NOT_FOUND',
                        message: 'User not found',
                        timestamp: new Date().toISOString(),
                    },
                });
            }

            res.json({
                success: true,
                data: {
                    user,
                    userRole,
                },
            });
        }
    } catch (error) {
        logger.error('Error retrieving users:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'USERS_FETCH_ERROR',
                message: 'Failed to retrieve user information',
                timestamp: new Date().toISOString(),
            },
        });
    }
}));

// Eligibility endpoint removed - authorization now based on User model fields (role, isCoordinator)

/**
 * GET /api/users/profile
 * Get current user's profile
 */
router.get('/profile', authenticate, asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;

    try {
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                error: {
                    code: 'USER_NOT_FOUND',
                    message: 'User not found',
                },
            });
        }

        res.json({
            success: true,
            data: {
                _id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                department: user.department,
                studentId: user.studentId,
                facultyId: user.facultyId,
                isCoordinator: user.isCoordinator,
                lastSeen: user.lastSeen,
                createdAt: user.createdAt,
            },
        });

    } catch (error) {
        logger.error('Error fetching profile:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'PROFILE_FETCH_FAILED',
                message: 'Failed to fetch profile information',
            },
        });
    }
}));

// Profile and avatar endpoints removed - profile and avatar fields no longer exist in User model

/**
 * PATCH /api/users/me
 * Update current user's profile
 */
router.patch('/me', authenticate, asyncHandler(async (req: Request, res: Response) => {
    // View-only (D11) is otherwise a zero-write role, but its own profile is
    // a documented self-scoped exception (same category as the calendar
    // connection and notification-read state): it still goes through the
    // onboarding wizard on first login so we have its name/contact/
    // department on file, even though the role never writes portal data.
    const userId = req.user!.id;
    const {
        name,
        firstName,
        lastName,
        initial,
        designation,
        dateOfJoining,
        mobileNumber,
        specialisation,
        departmentOther,
        specialisationOther,
        studentId,
        facultyId,
        department,
        gender,
        cabinLocation,
        cgpa,
        turnstileToken
    } = req.body;
    let updates: any = {};

    // G3: studentId/facultyId format is institute-specific, not a hardcoded
    // literal — the User model's own async validator (models/User.ts) covers
    // direct .save() paths, but findByIdAndUpdate's update validators don't
    // reliably get sibling-field (instituteId) context, so this route checks
    // explicitly too. Also gates GD11's Turnstile widget: this is the only
    // PATCH /me caller that ever sets these fields (the onboarding modal),
    // so gating on their presence never affects the Profile/Settings/CGPA/
    // cabin-location-only callers that share this route.
    if (studentId !== undefined || facultyId !== undefined) {
        const verified = await getTurnstileVerifier().verify(turnstileToken, req.ip);
        if (!verified) {
            return res.status(400).json({
                success: false,
                error: {
                    code: 'TURNSTILE_VERIFICATION_FAILED',
                    message: 'Verification failed. Please try again.',
                },
            });
        }

        const institute = req.user!.instituteId ? await getInstituteById(req.user!.instituteId) : null;
        if (studentId !== undefined && !testIdFormat(studentId.trim(), institute?.studentIdFormat)) {
            return res.status(400).json({
                success: false,
                error: {
                    code: 'INVALID_STUDENT_ID_FORMAT',
                    message: `Registration number must match the format ${institute?.studentIdFormat?.example ?? ''}`.trim(),
                },
            });
        }
        if (facultyId !== undefined && !testIdFormat(facultyId.trim(), institute?.facultyIdFormat)) {
            return res.status(400).json({
                success: false,
                error: {
                    code: 'INVALID_FACULTY_ID_FORMAT',
                    message: `Employee ID must match the format ${institute?.facultyIdFormat?.example ?? ''}`.trim(),
                },
            });
        }

        // G13: server-side source of truth for the mandatory mobile-verification
        // gate — the onboarding modal's client-side check (disabled Continue
        // button) is a UX convenience, not the boundary. Same studentId/facultyId
        // presence signals "this is onboarding completion" as the Turnstile check
        // above. Only enforced once the feature is actually active (real
        // credentials + approved template) — stays a no-op otherwise, matching
        // the plan's "ships disabled" requirement.
        if (isSmsOtpActive()) {
            const current = await User.findById(userId).select('mobileVerified mobileNumber');
            const numberChanging = mobileNumber !== undefined && mobileNumber.trim() !== current?.mobileNumber;
            if (!current?.mobileVerified || numberChanging) {
                return res.status(400).json({
                    success: false,
                    error: {
                        code: 'MOBILE_NOT_VERIFIED',
                        message: 'Please verify your mobile number before completing your profile',
                    },
                });
            }
        }
    }

    // Validate and add name to updates if provided
    if (name !== undefined) {
        updates.name = name.trim();
    }

    if (firstName !== undefined) updates.firstName = firstName.trim();
    if (lastName !== undefined) updates.lastName = lastName.trim();
    if (initial !== undefined) updates.initial = initial;
    if (designation !== undefined) updates.designation = designation;
    if (dateOfJoining !== undefined) updates.dateOfJoining = dateOfJoining;
    if (mobileNumber !== undefined) updates.mobileNumber = mobileNumber.trim();
    if (specialisation !== undefined) updates.specialisation = specialisation.trim();
    if (departmentOther !== undefined) updates.departmentOther = departmentOther.trim();
    if (specialisationOther !== undefined) updates.specialisationOther = specialisationOther.trim();
    if (studentId !== undefined) updates.studentId = studentId.trim();
    if (facultyId !== undefined) updates.facultyId = facultyId.trim();
    if (department !== undefined) updates.department = department.trim();
    if (gender !== undefined) updates.gender = gender;
    // P4 (item 18): faculty cabin/office location, editable from onboarding and the faculty meetings page
    if (cabinLocation !== undefined) updates.cabinLocation = cabinLocation.trim();

    // CGPA only applies to students; it affects admission review so it gets
    // its own explicit audit call below rather than relying on this route's
    // (pre-existing, out of scope here) lack of audit coverage for its other fields.
    if (cgpa !== undefined) {
        if (req.user!.role !== 'student') {
            return res.status(400).json({
                success: false,
                error: {
                    code: 'CGPA_NOT_APPLICABLE',
                    message: 'CGPA can only be set for student accounts',
                },
            });
        }
        const cgpaNumber = Number(cgpa);
        if (Number.isNaN(cgpaNumber) || cgpaNumber < 0 || cgpaNumber > 10) {
            return res.status(400).json({
                success: false,
                error: {
                    code: 'INVALID_CGPA',
                    message: 'CGPA must be a number between 0 and 10',
                },
            });
        }
        updates.cgpa = cgpaNumber;
    }

    if (Object.keys(updates).length === 0) {
        return res.status(400).json({
            success: false,
            error: {
                code: 'VALIDATION_ERROR',
                message: 'No valid fields to update',
            },
        });
    }

    // Whether this PATCH is the one that completes the onboarding wizard —
    // the user's display name going from unset to set. Sent as an email/in-app
    // note *after* the response, so a notification hiccup never 500s a
    // successful profile save.
    let onboardingJustCompleted = false;

    try {
        const priorSnapshot = ('cgpa' in updates || 'name' in updates)
            ? await User.findById(userId).select('cgpa name').lean()
            : null;
        const priorCgpa = priorSnapshot?.cgpa;

        const user = await User.findByIdAndUpdate(
            userId,
            { $set: updates },
            { new: true, runValidators: true }
        ).select('-googleId -__v');

        if (!user) {
            return res.status(404).json({
                success: false,
                error: {
                    code: 'USER_NOT_FOUND',
                    message: 'User not found',
                },
            });
        }

        if ('cgpa' in updates) {
            await audit({
                req,
                action: 'user.cgpa-update',
                entity: 'User',
                entityId: user._id,
                before: { cgpa: priorCgpa },
                after: { cgpa: user.cgpa },
            });
        }

        logger.info(`Profile updated for user: ${user.email}`, updates);

        onboardingJustCompleted =
            !!updates.name && !(priorSnapshot?.name && priorSnapshot.name.trim().length > 0);

        res.json({
            success: true,
            data: {
                message: 'Profile updated successfully',
                user: {
                    _id: user._id,
                    role: user.role,
                    ...serializeUserFields(user),
                }
            },
        });

    } catch (error) {
        logger.error('Error updating profile:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'PROFILE_UPDATE_FAILED',
                message: 'Failed to update profile',
            },
        });
    }

    // Post-response, best-effort: a one-time "your account is ready" note when
    // onboarding completes. Idempotent (guards on a prior row), non-fatal.
    if (onboardingJustCompleted) {
        try {
            const already = await Notification.exists({ userId, templateKey: 'user.onboarding-complete' });
            if (!already) {
                let instituteName: string | undefined;
                try {
                    const inst = req.user!.instituteId ? await getInstituteById(req.user!.instituteId) : null;
                    instituteName = inst?.name || undefined;
                } catch { /* institute lookup is optional context */ }
                await sendNotification({
                    userId,
                    templateKey: 'user.onboarding-complete',
                    data: { name: updates.name, instituteName },
                });
            }
        } catch (err) {
            logger.warn(
                `onboarding-complete notification skipped for ${userId}: ${err instanceof Error ? err.message : String(err)}`
            );
        }
    }
}));

/**
 * PUT /api/users/name
 * Update user's display name
 */
router.put('/name', authenticate, asyncHandler(async (req: Request, res: Response) => {
    // Self-scoped exception to D11's zero-write rule — see PATCH /me above.
    const userId = req.user!.id;
    const { name } = req.body;

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
        return res.status(400).json({
            success: false,
            error: {
                code: 'VALIDATION_ERROR',
                message: 'Valid name is required',
            },
        });
    }

    // Validate name format (only letters, spaces, and common punctuation)
    const nameRegex = /^[a-zA-Z\s.'-]+$/;
    if (!nameRegex.test(name.trim())) {
        return res.status(400).json({
            success: false,
            error: {
                code: 'VALIDATION_ERROR',
                message: 'Name can only contain letters, spaces, and common punctuation (. \' -)',
            },
        });
    }

    // Validate name length
    if (name.trim().length < 2 || name.trim().length > 100) {
        return res.status(400).json({
            success: false,
            error: {
                code: 'VALIDATION_ERROR',
                message: 'Name must be between 2 and 100 characters',
            },
        });
    }

    try {
        const user = await User.findById(userId);

        if (!user) {
            return res.status(404).json({
                success: false,
                error: {
                    code: 'USER_NOT_FOUND',
                    message: 'User not found',
                },
            });
        }

        const oldName = user.name;
        user.name = name.trim();
        await user.save();

        logger.info(`Name updated for user: ${user.email} (${oldName} -> ${user.name})`);

        res.json({
            success: true,
            data: {
                message: 'Name updated successfully',
                name: user.name,
            },
        });

    } catch (error) {
        logger.error('Error updating name:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'NAME_UPDATE_FAILED',
                message: 'Failed to update name',
            },
        });
    }
}));

/**
 * GET /api/users/dashboard-data
 * Get comprehensive dashboard data for current user (students)
 * Includes: user info, group info, project assignment, faculty info
 */
router.get('/dashboard-data', authenticate, asyncHandler(async (req: Request, res: Response) => {
    const userId = req.user!.id;
    const userRole = req.user!.role;

    try {
        const user = await User.findById(userId).select('-googleId -__v');

        if (!user) {
            return res.status(404).json({
                success: false,
                error: {
                    code: 'USER_NOT_FOUND',
                    message: 'User not found',
                    timestamp: new Date().toISOString(),
                },
            });
        }

        let dashboardData: any = {
            user: {
                _id: user._id,
                name: user.name,
                email: user.email,
                role: user.role,
                department: user.department,
                studentId: user.studentId,
                facultyId: user.facultyId,
                isCoordinator: user.isCoordinator,
                cabinLocation: user.cabinLocation,
            }
        };

        // For students, group/project/faculty/windows resolve per-track via
        // Enrollment (P1) — a student can hold more than one active enrollment
        // at once (D3), so P9A.4 builds one summary per track instead of
        // flattening to a single group.
        if (userRole === 'student') {
            const { getStudentDashboardTracks } = await import('../services/studentDashboardService');
            dashboardData.tracks = await getStudentDashboardTracks(new mongoose.Types.ObjectId(userId));

            // Recent-applications panel stays flat (spans all tracks, not track-scoped).
            const { getApplicationsForUser } = await import('../services/applicationService');
            const applications = await getApplicationsForUser(new mongoose.Types.ObjectId(userId));
            dashboardData.applications = applications;
            dashboardData.studentStatus = {
                applicationsCount: applications.length,
                approvedApplications: applications.filter((app: any) => app.status === 'approved').length,
            };
        }

        res.json({
            success: true,
            data: dashboardData,
        });

    } catch (error) {
        logger.error('Error fetching dashboard data:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'DASHBOARD_FETCH_FAILED',
                message: 'Failed to fetch dashboard data',
                timestamp: new Date().toISOString(),
            },
        });
    }
}));

/**
 * GET /api/users/faculty-dashboard
 * Read-only action-queue aggregate for the faculty home page (P9A.5, item 20):
 * supervised groups/projects per track, pending applications, pending MoM
 * approvals, grading progress per DOM component, panel duties, upcoming
 * meetings, pending reschedule/meeting requests. 1-2 queries worth of network
 * round trips from the client's perspective, not N fan-out calls.
 */
router.get('/faculty-dashboard', authenticate, authorize('faculty', 'coordinator'), asyncHandler(async (req: Request, res: Response) => {
    try {
        const { getFacultyDashboard } = await import('../services/facultyDashboardService');
        const data = await getFacultyDashboard(new mongoose.Types.ObjectId(req.user!.id));
        res.json({ success: true, data });
    } catch (error) {
        logger.error('Error fetching faculty dashboard data:', error);
        res.status(500).json({
            success: false,
            error: {
                code: 'FACULTY_DASHBOARD_FETCH_FAILED',
                message: 'Failed to fetch faculty dashboard data',
                timestamp: new Date().toISOString(),
            },
        });
    }
}));

export default router;
