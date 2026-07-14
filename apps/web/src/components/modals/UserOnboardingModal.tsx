import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useAuthStore } from '../../stores/authStore';
import { userService } from '../../services/userService';
import { DEPARTMENTS, SPECIALISATIONS, INITIALS, DESIGNATIONS, GENDERS, isStudentRole } from '../../utils/constants';
import { toast } from 'sonner';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from "../ui/select";
import { Input } from "../ui/Input";
import { Button } from "../ui/Button";
import { Label } from "../ui/label";
import { CompactDatePicker } from '../ui/CompactDatePicker';
import { AlertCircle } from 'lucide-react';
import { now, getLocalTimeZone } from "@internationalized/date";

interface UserOnboardingModalProps {
    isOpen: boolean;
}

export function UserOnboardingModal({ isOpen }: UserOnboardingModalProps) {
    const { user, updateUser } = useAuthStore();
    const isStudent = isStudentRole(user?.role);

    // Common fields
    const [firstName, setFirstName] = useState('');
    const [lastName, setLastName] = useState('');
    const [mobileNumber, setMobileNumber] = useState('');
    const [gender, setGender] = useState('');
    const [department, setDepartment] = useState('');
    const [departmentOther, setDepartmentOther] = useState('');
    const [specialisation, setSpecialisation] = useState('');
    const [specialisationOther, setSpecialisationOther] = useState('');

    // Student specific
    const [studentIdSuffix, setStudentIdSuffix] = useState(''); // 11 digits after AP

    // Faculty specific
    const [initial, setInitial] = useState('');
    const [designation, setDesignation] = useState('');
    const [facultyId, setFacultyId] = useState('');
    const [dateOfJoining, setDateOfJoining] = useState<string | null>(null);
    const [cabinLocation, setCabinLocation] = useState('');

    const [isSubmitting, setIsSubmitting] = useState(false);
    const [errors, setErrors] = useState<Record<string, string>>({});
    const [isChecked, setIsChecked] = useState(false);

    useEffect(() => {
        if (user?.name) {
            const parts = user.name.split(' ');
            if (parts.length >= 2) {
                setFirstName(parts[0]);
                setLastName(parts.slice(1).join(' '));
            } else {
                setFirstName(user.name);
            }
        }
    }, [user]);

    if (!isOpen) return null;

    const validate = () => {
        const newErrors: Record<string, string> = {};

        if (!firstName.trim()) newErrors.firstName = 'First name is required';
        if (!lastName.trim()) newErrors.lastName = 'Last name is required';

        if (!mobileNumber || !/^\d{10}$/.test(mobileNumber)) {
            newErrors.mobileNumber = 'Mobile number must be 10 digits';
        }
        if (!gender) newErrors.gender = 'Gender is required';

        if (!department) newErrors.department = 'Department is required';
        if (department === 'Others' && !departmentOther.trim()) {
            newErrors.departmentOther = 'Please specify your department';
        }

        if (!specialisation) newErrors.specialisation = 'Specialisation is required';
        if (specialisation === 'Others' && !specialisationOther.trim()) {
            newErrors.specialisationOther = 'Please specify your specialisation';
        }

        if (isStudent) {
            if (!studentIdSuffix || !/^\d{11}$/.test(studentIdSuffix)) {
                newErrors.studentId = 'Registration number must be 11 digits after AP';
            }
        } else {
            if (!initial) newErrors.initial = 'Initial is required';
            if (!designation) newErrors.designation = 'Designation is required';
            if (!facultyId.trim()) newErrors.facultyId = 'Employee ID is required';
            if (!dateOfJoining) newErrors.dateOfJoining = 'Date of joining is required';
        }

        if (!isChecked) {
            newErrors.agreement = 'You must confirm that all details are accurate to proceed';
        }

        setErrors(newErrors);
        return Object.keys(newErrors).length === 0;
    };

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault();

        if (!validate()) {
            toast.error('Please fix the errors in the form');
            return;
        }

        setIsSubmitting(true);

        try {
            const profileData: any = {
                firstName: firstName.trim(),
                lastName: lastName.trim(),
                name: `${firstName.trim()} ${lastName.trim()}`,
                mobileNumber: mobileNumber.trim(),
                gender,
                department: department === 'Others' ? departmentOther.trim() : department,
                specialisation: specialisation === 'Others' ? specialisationOther.trim() : specialisation,
            };

            if (isStudent) {
                profileData.studentId = `AP${studentIdSuffix}`;
            } else {
                profileData.initial = initial;
                profileData.designation = designation;
                profileData.facultyId = facultyId.trim();
                profileData.dateOfJoining = dateOfJoining;
                if (cabinLocation.trim()) profileData.cabinLocation = cabinLocation.trim();
            }

            const updatedUser = await userService.updateProfile(profileData);

            if (updatedUser) {
                updateUser(updatedUser);
                toast.success(`Welcome, ${updatedUser.firstName || updatedUser.name}!`);
            }
        } catch (error: any) {
            console.error('Failed to update profile:', error);
            const errorMessage = error.response?.data?.error?.message || 'Failed to update profile. Please try again.';
            toast.error(errorMessage);
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <AnimatePresence>
            <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 overflow-y-auto bg-background/80 backdrop-blur-md">
                <motion.div
                    initial={{ opacity: 0, scale: 0.95, y: 20 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.95, y: 20 }}
                    className="relative w-full max-w-2xl bg-white rounded-[2.5rem] shadow-2xl border border-slate-200 overflow-hidden my-8"
                >
                    <div className="p-10">
                        <div className="text-center mb-10">
                            <h2 className="text-3xl font-black text-slate-900 mb-2 tracking-tight">
                                Welcome to SRMAP Project Portal
                            </h2>
                            <p className="text-slate-500 font-medium text-base max-w-md mx-auto leading-relaxed">
                                Let's get your profile set up. Please fill in your details to continue.
                            </p>
                        </div>

                        <form onSubmit={handleSubmit} className="space-y-8">
                            {/* Name Section */}
                            <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-end">
                                {!isStudent && (
                                    <div className="md:col-span-3 space-y-2">
                                        <Label className="text-sm font-bold text-slate-700 ml-1">Initial <span className="text-red-500">*</span></Label>
                                        <Select value={initial} onValueChange={setInitial}>
                                            <SelectTrigger className={`h-12 rounded-2xl bg-slate-50/50 ${errors.initial ? 'border-red-500' : 'border-slate-200'}`}>
                                                <SelectValue placeholder="Initial" />
                                            </SelectTrigger>
                                            <SelectContent className="rounded-2xl border-slate-200 bg-white z-[9999]">
                                                {INITIALS.map(i => <SelectItem key={i} value={i}>{i}</SelectItem>)}
                                            </SelectContent>
                                        </Select>
                                    </div>
                                )}
                                <div className={`${isStudent ? 'md:col-span-6' : 'md:col-span-4'} space-y-2`}>
                                    <Label className="text-sm font-bold text-slate-700 ml-1">First Name <span className="text-red-500">*</span></Label>
                                    <Input
                                        value={firstName}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setFirstName(val.charAt(0).toUpperCase() + val.slice(1));
                                        }}
                                        placeholder="e.g. John"
                                        className={`h-12 rounded-2xl bg-slate-50/50 ${errors.firstName ? 'border-red-500' : 'border-slate-200'}`}
                                    />
                                </div>
                                <div className={`${isStudent ? 'md:col-span-6' : 'md:col-span-5'} space-y-2`}>
                                    <Label className="text-sm font-bold text-slate-700 ml-1">Last Name <span className="text-red-500">*</span></Label>
                                    <Input
                                        value={lastName}
                                        onChange={(e) => {
                                            const val = e.target.value;
                                            setLastName(val.charAt(0).toUpperCase() + val.slice(1));
                                        }}
                                        placeholder="e.g. Doe"
                                        className={`h-12 rounded-2xl bg-slate-50/50 ${errors.lastName ? 'border-red-500' : 'border-slate-200'}`}
                                    />
                                </div>
                            </div>

                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                {/* Role Specific Fields */}
                                {isStudent ? (
                                    <div className="space-y-2">
                                        <Label className="text-sm font-bold text-slate-700 ml-1">Registration Number <span className="text-red-500">*</span></Label>
                                        <div className="relative flex items-center">
                                            <div className="absolute left-4 font-bold text-slate-400 select-none">AP</div>
                                            <Input
                                                value={studentIdSuffix}
                                                onChange={(e) => setStudentIdSuffix(e.target.value.replace(/\D/g, '').slice(0, 11))}
                                                placeholder="11 digit number"
                                                className={`h-12 pl-12 rounded-2xl bg-slate-50/50 ${errors.studentId ? 'border-red-500' : 'border-slate-200'}`}
                                            />
                                        </div>
                                        {errors.studentId && <p className="text-[10px] text-red-500 font-bold mt-1 ml-1 flex items-center gap-1"><AlertCircle className="w-3 h-3" /> {errors.studentId}</p>}
                                    </div>
                                ) : (
                                    <>
                                        <div className="space-y-2">
                                            <Label className="text-sm font-bold text-slate-700 ml-1">Designation <span className="text-red-500">*</span></Label>
                                            <Select value={designation} onValueChange={setDesignation}>
                                                <SelectTrigger className={`h-12 rounded-2xl bg-slate-50/50 ${errors.designation ? 'border-red-500' : 'border-slate-200'}`}>
                                                    <SelectValue placeholder="Select Designation" />
                                                </SelectTrigger>
                                                <SelectContent className="rounded-2xl border-slate-200 bg-white z-[9999]">
                                                    {DESIGNATIONS.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-2">
                                            <Label className="text-sm font-bold text-slate-700 ml-1">Employee ID <span className="text-red-500">*</span></Label>
                                            <Input
                                                value={facultyId}
                                                onChange={(e) => setFacultyId(e.target.value)}
                                                placeholder="Your Employee ID"
                                                className={`h-12 rounded-2xl bg-slate-50/50 ${errors.facultyId ? 'border-red-500' : 'border-slate-200'}`}
                                            />
                                        </div>
                                        <div className="space-y-2">
                                            <Label className="text-sm font-bold text-slate-700 ml-1">Cabin / Office Location</Label>
                                            <Input
                                                value={cabinLocation}
                                                onChange={(e) => setCabinLocation(e.target.value)}
                                                placeholder="e.g. Block C, Room 204 (optional)"
                                                maxLength={200}
                                                className="h-12 rounded-2xl bg-slate-50/50 border-slate-200"
                                            />
                                            <p className="text-[10px] text-slate-400 ml-1">Shown to students — you can change this anytime from Settings.</p>
                                        </div>
                                    </>
                                )}

                                {/* Email (Read-only) */}
                                <div className="space-y-2">
                                    <Label className="text-sm font-bold text-slate-700 ml-1">Institutional Email ID</Label>
                                    <Input
                                        value={user?.email || ''}
                                        disabled
                                        className="h-12 rounded-2xl bg-slate-100/50 border-slate-200 text-slate-500 font-medium cursor-not-allowed"
                                    />
                                </div>

                                {/* Mobile Number */}
                                <div className="space-y-2">
                                    <Label className="text-sm font-bold text-slate-700 ml-1">Mobile Number <span className="text-red-500">*</span></Label>
                                    <Input
                                        value={mobileNumber}
                                        onChange={(e) => setMobileNumber(e.target.value.replace(/\D/g, '').slice(0, 10))}
                                        placeholder="10 digit number"
                                        className={`h-12 rounded-2xl bg-slate-50/50 ${errors.mobileNumber ? 'border-red-500' : 'border-slate-200'}`}
                                    />
                                    {errors.mobileNumber && <p className="text-[10px] text-red-500 font-bold mt-1 ml-1 flex items-center gap-1"><AlertCircle className="w-3 h-3" /> {errors.mobileNumber}</p>}
                                </div>

                                {/* Date of Joining (Faculty only) */}
                                {!isStudent && (
                                    <div className="space-y-2">
                                        <Label className="text-sm font-bold text-slate-700 ml-1">Date of Joining <span className="text-red-500">*</span></Label>
                                        <CompactDatePicker
                                            label=""
                                            value={dateOfJoining}
                                            onChange={setDateOfJoining}
                                            className={errors.dateOfJoining ? 'border-red-500' : ''}
                                            hideTime={true}
                                            disableMinValueDefault={true}
                                            maxValue={now(getLocalTimeZone())}
                                        />
                                    </div>
                                )}

                                {/* Gender Selection */}
                                <div className="space-y-2">
                                    <Label className="text-sm font-bold text-slate-700 ml-1">Gender <span className="text-red-500">*</span></Label>
                                    <Select value={gender} onValueChange={setGender}>
                                        <SelectTrigger className={`h-12 rounded-2xl bg-slate-50/50 ${errors.gender ? 'border-red-500' : 'border-slate-200'}`}>
                                            <SelectValue placeholder="Select Gender" />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-2xl border-slate-200 bg-white z-[9999]">
                                            {GENDERS.map(g => <SelectItem key={g} value={g}>{g}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            {/* Department & Specialisation */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-3">
                                    <Label className="text-sm font-bold text-slate-700 ml-1">Department <span className="text-red-500">*</span></Label>
                                    <Select value={department} onValueChange={setDepartment}>
                                        <SelectTrigger className={`h-12 rounded-2xl bg-slate-50/50 ${errors.department ? 'border-red-500' : 'border-slate-200'}`}>
                                            <SelectValue placeholder="Select Department" />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-2xl border-slate-200 bg-white z-[9999]">
                                            {DEPARTMENTS.map(d => <SelectItem key={d} value={d}>{d}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                    {department === 'Others' && (
                                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                                            <Input
                                                value={departmentOther}
                                                onChange={(e) => setDepartmentOther(e.target.value)}
                                                placeholder="Please specify your department"
                                                className={`h-12 rounded-2xl mt-2 bg-slate-50/50 ${errors.departmentOther ? 'border-red-500' : 'border-slate-200'}`}
                                            />
                                        </motion.div>
                                    )}
                                </div>

                                <div className="space-y-3">
                                    <Label className="text-sm font-bold text-slate-700 ml-1">Specialisation <span className="text-red-500">*</span></Label>
                                    <Select value={specialisation} onValueChange={setSpecialisation}>
                                        <SelectTrigger className={`h-12 rounded-2xl bg-slate-50/50 ${errors.specialisation ? 'border-red-500' : 'border-slate-200'}`}>
                                            <SelectValue placeholder="Select Specialisation" />
                                        </SelectTrigger>
                                        <SelectContent className="rounded-2xl border-slate-200 bg-white z-[9999]">
                                            {SPECIALISATIONS.map(s => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                                        </SelectContent>
                                    </Select>
                                    {specialisation === 'Others' && (
                                        <motion.div initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }}>
                                            <Input
                                                value={specialisationOther}
                                                onChange={(e) => setSpecialisationOther(e.target.value)}
                                                placeholder="Please specify your specialisation"
                                                className={`h-12 rounded-2xl mt-2 bg-slate-50/50 ${errors.specialisationOther ? 'border-red-500' : 'border-slate-200'}`}
                                            />
                                        </motion.div>
                                    )}
                                </div>
                            </div>

                            {/* Warning and Confirmation Block */}
                            <div className="space-y-4 rounded-[1.5rem] border border-amber-200 bg-amber-50/40 p-5">
                                <div className="flex gap-3">
                                    <AlertCircle className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
                                    <div className="space-y-1">
                                        <h4 className="text-sm font-bold text-amber-900">Critical Verification Required</h4>
                                        <p className="text-xs text-amber-800 leading-relaxed font-medium">
                                            Upon submission, you will not be able to modify any of your profile details. You hold full liability for any incorrect information entered and its consequences.
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-start gap-3 pt-3 border-t border-amber-200/50">
                                    <input
                                        type="checkbox"
                                        id="confirm-details"
                                        checked={isChecked}
                                        onChange={(e) => setIsChecked(e.target.checked)}
                                        className={`w-5 h-5 rounded border-slate-300 text-amber-600 focus:ring-amber-500 mt-0.5 accent-amber-600 cursor-pointer ${
                                            errors.agreement ? 'border-red-500 focus:ring-red-500 accent-red-600' : ''
                                        }`}
                                    />
                                    <label htmlFor="confirm-details" className="text-xs font-bold text-slate-700 leading-snug cursor-pointer select-none">
                                        I verify that the entered details are accurate, and I accept full liability for any consequences of incorrect information. <span className="text-red-500">*</span>
                                    </label>
                                </div>
                                {errors.agreement && (
                                    <p className="text-[10px] text-red-500 font-bold mt-1 ml-8 flex items-center gap-1">
                                        <AlertCircle className="w-3 h-3" /> {errors.agreement}
                                    </p>
                                )}
                            </div>

                            <Button
                                type="submit"
                                disabled={isSubmitting}
                                className="w-full h-16 bg-primary hover:bg-primary/90 text-white font-black text-xl rounded-[1.5rem] shadow-xl shadow-primary/20 transition-all hover:scale-[1.01] active:scale-[0.99] disabled:opacity-50"
                            >
                                {isSubmitting ? (
                                    <div className="flex items-center gap-3">
                                        <div className="w-6 h-6 border-3 border-white/30 border-t-white rounded-full animate-spin" />
                                        <span>Saving Profile...</span>
                                    </div>
                                ) : (
                                    'Complete Onboarding'
                                )}
                            </Button>
                        </form>
                    </div>
                </motion.div>
            </div>
        </AnimatePresence>
    );
}
