export type PortalRole = 'student' | 'lecturer' | 'hod' | 'head_of_department' | 'nursing_hod' | 'tvet_hod' | 'institution_admin' | 'finance_officer' | 'superadmin' | 'super_admin' | 'staff';
export type NativeModule = { id: string; title: string; description: string; roles: PortalRole[]; sourceRoute: string; status: 'migration-ready' | 'backend-audit-required'; };
const allTeaching: PortalRole[] = ['lecturer','hod','head_of_department','nursing_hod','tvet_hod'];
const admin: PortalRole[] = ['institution_admin','superadmin','super_admin'];
export const nativeModules: NativeModule[] = [
 {id:'learning',title:'My Learning',description:'Registered units, learning materials and assignments',roles:['student'],sourceRoute:'/platform/student.html#learning',status:'backend-audit-required'},
 {id:'timetable',title:'Timetable',description:'Classes, venues and lecturer sessions',roles:['student',...allTeaching],sourceRoute:'/platform/student.html#timetable',status:'backend-audit-required'},
 {id:'examinations',title:'Examinations',description:'Exam cards, schedules, assessments and results',roles:['student',...allTeaching],sourceRoute:'/platform/student.html#examinations',status:'backend-audit-required'},
 {id:'finance',title:'Finance',description:'Fees, balances, payments and reconciliation',roles:['student','finance_officer',...admin],sourceRoute:'/platform/student.html#finance',status:'backend-audit-required'},
 {id:'attendance',title:'Attendance',description:'Class and clinical attendance workflows',roles:['student',...allTeaching,...admin],sourceRoute:'/platform/student.html#attendance',status:'backend-audit-required'},
 {id:'research',title:'Research',description:'Projects, submissions, review and supervision',roles:['student',...allTeaching,...admin],sourceRoute:'/platform/student.html#research',status:'backend-audit-required'},
 {id:'online-learning',title:'Online Learning',description:'Resources, assignments, submissions and marking',roles:allTeaching,sourceRoute:'/platform/lecturer.html#online-learning',status:'backend-audit-required'},
 {id:'teaching',title:'Teaching',description:'Assigned units, class lists and teaching records',roles:allTeaching,sourceRoute:'/platform/lecturer.html#teaching',status:'backend-audit-required'},
 {id:'institution-overview',title:'Institution Overview',description:'Institution performance and activity',roles:admin,sourceRoute:'/platform/institution-admin.html#overview',status:'backend-audit-required'},
 {id:'users',title:'Users & Roles',description:'Students, lecturers, staff and role access',roles:admin,sourceRoute:'/platform/institution-admin.html#users',status:'backend-audit-required'},
 {id:'academic-structure',title:'Academic Structure',description:'Programmes, intakes, semesters and blocks',roles:admin,sourceRoute:'/platform/institution-admin.html#academic-structure',status:'backend-audit-required'},
 {id:'administration',title:'Administration',description:'Institution settings, permissions and configuration',roles:admin,sourceRoute:'/platform/institution-admin.html#settings',status:'backend-audit-required'},
];
export const modulesForRole = (role: string) => nativeModules.filter(module => module.roles.includes(role as PortalRole));
