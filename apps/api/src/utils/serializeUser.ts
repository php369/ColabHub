import { IUser } from '../models/User';

/**
 * The flat, onboarding-collected field list shared by every hand-picked
 * user object sent to the client (login, refresh, /me, PATCH /me). Each
 * call site still owns its own id/role handling — those differ slightly
 * per endpoint (e.g. /me overrides role with the live authorization
 * result) — this only centralizes the part that was being hand-copied
 * identically in four places.
 */
export function serializeUserFields(user: IUser) {
  return {
    name: user.name,
    firstName: user.firstName,
    lastName: user.lastName,
    email: user.email,
    instituteId: user.instituteId?.toString(),
    department: user.department,
    studentId: user.studentId,
    facultyId: user.facultyId,
    isCoordinator: user.isCoordinator,
    initial: user.initial,
    designation: user.designation,
    dateOfJoining: user.dateOfJoining,
    mobileNumber: user.mobileNumber,
    mobileVerified: user.mobileVerified ?? false,
    mobileVerifiedAt: user.mobileVerifiedAt,
    specialisation: user.specialisation,
    departmentOther: user.departmentOther,
    specialisationOther: user.specialisationOther,
    gender: user.gender,
    cabinLocation: user.cabinLocation,
    cgpa: user.cgpa,
    lastSeen: user.lastSeen,
  };
}
