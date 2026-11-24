import { PrismaClient } from '@prisma/client';
import bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  console.log('Seeding database with User Role Matrix...');

  // 1. Roles
  const rolesData = [
    'HEAD_OF_HR',
    'HR_RECRUITMENT',
    'HR_ADMIN',
    'HR_ATTENDANCE',
    'HR_PAYROLL',
    'HR_PERFORMANCE',
    'HR_LND',
    'EMPLOYEE',
  ];

  const roles = [];
  for (const roleName of rolesData) {
    const role = await prisma.role.upsert({
      where: { name: roleName },
      update: {},
      create: { name: roleName },
    });
    roles.push(role);
  }
  console.log(`Created ${roles.length} roles.`);

  // 2. All Permissions from Matrix
  const permissionsData = [
    'ATTENDANCE_CREATE', 'ATTENDANCE_UPDATE',
    'DEPARTMENT_CREATE', 'DEPARTMENT_READ', 'DEPARTMENT_UPDATE',
    'DOCUMENT_UPLOAD',
    'EMPLOYEE_ACTIVATE', 'EMPLOYEE_CREATE', 'EMPLOYEE_READ', 'EMPLOYEE_UPDATE',
    'LEAVE_CREATE', 'LEAVE_UPDATE',
    'LND_CREATE', 'LND_READ', 'LND_UPDATE',
    'OVERTIME_CREATE', 'OVERTIME_UPDATE',
    'PAYROLL_CREATE', 'PAYROLL_LOCK', 'PAYROLL_READ', 'PAYROLL_APPROVE',
    'PERFORMANCE_APPROVE', 'PERFORMANCE_CREATE', 'PERFORMANCE_UPDATE',
    'PIP_CREATE', 'PIP_UPDATE',
    'POSITION_CREATE', 'POSITION_READ', 'POSITION_UPDATE',
    'PROMOTION_APPROVE', 'PROMOTION_CREATE', 'PROMOTION_READ',
    'RECRUITMENT_CREATE', 'RECRUITMENT_READ', 'RECRUITMENT_UPDATE',
    'SHIFT_CREATE', 'TIMESHEET_READ',
    'USER_CREATE', 'USER_READ', 'USER_ROLE_ASSIGN',
    'WORKFORCE_CREATE', 'WORKFORCE_READ', 'WORKFORCE_APPROVE'
  ];

  const permissions = [];
  for (const perm of permissionsData) {
    const permission = await prisma.permission.upsert({
      where: { action: perm },
      update: {},
      create: { action: perm },
    });
    permissions.push(permission);
  }
  console.log(`Created ${permissions.length} permissions.`);

  // Matrix mappings
  const rolePermissionsMap: Record<string, string[]> = {
    'HEAD_OF_HR': permissionsData, // ✅ All permissions
    'HR_RECRUITMENT': [
      'WORKFORCE_CREATE', 'WORKFORCE_READ', 
      'RECRUITMENT_CREATE', 'RECRUITMENT_READ', 'RECRUITMENT_UPDATE',
      'EMPLOYEE_READ', 'DEPARTMENT_READ', 'POSITION_READ'
    ],
    'HR_ADMIN': [
      'WORKFORCE_READ', 'RECRUITMENT_READ',
      'EMPLOYEE_CREATE', 'EMPLOYEE_READ', 'EMPLOYEE_UPDATE', 'EMPLOYEE_ACTIVATE', 'DOCUMENT_UPLOAD',
      'DEPARTMENT_CREATE', 'DEPARTMENT_READ', 'DEPARTMENT_UPDATE',
      'POSITION_CREATE', 'POSITION_READ', 'POSITION_UPDATE',
      'PROMOTION_CREATE', 'PROMOTION_READ',
      'USER_READ'
    ],
    'HR_ATTENDANCE': [
      'EMPLOYEE_READ', 'DEPARTMENT_READ', 'POSITION_READ', 'WORKFORCE_READ',
      'ATTENDANCE_CREATE', 'ATTENDANCE_UPDATE', 'SHIFT_CREATE', 'TIMESHEET_READ',
      'LEAVE_CREATE', 'LEAVE_UPDATE',
      'OVERTIME_CREATE', 'OVERTIME_UPDATE'
    ],
    'HR_PAYROLL': [
      'EMPLOYEE_READ', 'DEPARTMENT_READ', 'POSITION_READ', 'WORKFORCE_READ',
      'TIMESHEET_READ', 'PROMOTION_READ',
      'PAYROLL_CREATE', 'PAYROLL_READ', 'PAYROLL_LOCK'
    ],
    'HR_PERFORMANCE': [
      'EMPLOYEE_READ', 'DEPARTMENT_READ', 'POSITION_READ', 'WORKFORCE_READ',
      'PERFORMANCE_CREATE', 'PERFORMANCE_UPDATE', 'PERFORMANCE_APPROVE',
      'PROMOTION_CREATE', 'PROMOTION_READ',
      'PIP_CREATE', 'PIP_UPDATE',
      'LND_READ'
    ],
    'HR_LND': [
      'EMPLOYEE_READ', 'DEPARTMENT_READ', 'POSITION_READ', 'WORKFORCE_READ',
      'LND_CREATE', 'LND_READ', 'LND_UPDATE'
    ]
  };

  for (const roleName of rolesData) {
    const role = roles.find(r => r.name === roleName);
    if (!role) continue;
    
    const assignedPerms = rolePermissionsMap[roleName] || [];
    for (const permAction of assignedPerms) {
      const perm = permissions.find(p => p.action === permAction);
      if (perm) {
        await prisma.rolePermission.upsert({
          where: { roleId_permissionId: { roleId: role.id, permissionId: perm.id } },
          update: {}, create: { roleId: role.id, permissionId: perm.id },
        });
      }
    }
    console.log(`Assigned ${assignedPerms.length} permissions to ${roleName}`);
  }

  // 4. Create Users for all 7 HR Officer Roles
  const defaultPassword = await bcrypt.hash('password123', 10);
  const officerAccounts = [
    { email: process.env.SEED_EMAIL || 'head@hr.local', role: 'HEAD_OF_HR' },
    { email: 'recruiter@hr.local', role: 'HR_RECRUITMENT' },
    { email: 'admin@hr.local', role: 'HR_ADMIN' },
    { email: 'attendance@hr.local', role: 'HR_ATTENDANCE' },
    { email: 'payroll@hr.local', role: 'HR_PAYROLL' },
    { email: 'performance@hr.local', role: 'HR_PERFORMANCE' },
    { email: 'lnd@hr.local', role: 'HR_LND' },
  ];

  for (const account of officerAccounts) {
    let user = await prisma.user.findUnique({ where: { email: account.email } });
    if (!user) {
      user = await prisma.user.create({
        data: {
          email: account.email,
          password: defaultPassword,
          isActive: true,
        },
      });
      console.log(`Created user: ${account.email}`);
    }

    const assignedRole = roles.find((r) => r.name === account.role);
    if (assignedRole) {
      const userRoleExists = await prisma.userRole.findUnique({
        where: {
          userId_roleId: {
            userId: user.id,
            roleId: assignedRole.id,
          },
        },
      });
      if (!userRoleExists) {
        await prisma.userRole.create({
          data: {
            userId: user.id,
            roleId: assignedRole.id,
          },
        });
        console.log(`Assigned role ${account.role} to ${account.email}`);
      }
    }
  }

  // 5. Initial Master Data: Departments & Positions
  const deptEng = await prisma.department.upsert({
    where: { code: 'ENG' },
    update: {},
    create: {
      name: 'Engineering',
      code: 'ENG',
      description: 'Software Engineering & Infrastructure',
    },
  });

  const deptHr = await prisma.department.upsert({
    where: { code: 'HR' },
    update: {},
    create: {
      name: 'Human Resources',
      code: 'HR',
      description: 'People Operations and Talent',
    },
  });

  const posEng = await prisma.position.upsert({
    where: { code: 'FSE' },
    update: {},
    create: {
      title: 'Fullstack Engineer',
      code: 'FSE',
      departmentId: deptEng.id,
      salaryMin: 4500,
      salaryMax: 7500,
    },
  });

  await prisma.position.upsert({
    where: { code: 'HRS' },
    update: {},
    create: {
      title: 'HR Specialist',
      code: 'HRS',
      departmentId: deptHr.id,
      salaryMin: 3500,
      salaryMax: 5500,
    },
  });

  // 6. Master Data: Leave Types
  const ltAnnual = await prisma.leaveType.upsert({
    where: { name: 'Annual Leave' },
    update: {},
    create: {
      name: 'Annual Leave',
      description: 'Standard paid annual vacation',
      daysAllowed: 15,
      isPaid: true,
      requiresBalance: true,
    },
  });

  await prisma.leaveType.upsert({
    where: { name: 'Sick Leave' },
    update: {},
    create: {
      name: 'Sick Leave',
      description: 'Medical leave allowance',
      daysAllowed: 10,
      isPaid: true,
      requiresBalance: true,
    },
  });

  // 7. Master Data: Shift
  const standardShift = await prisma.shift.upsert({
    where: { name: 'Standard Business Shift' },
    update: {},
    create: {
      name: 'Standard Business Shift',
      startTime: '09:00',
      endTime: '17:00',
      breakDuration: 60,
      workingDays: '1,2,3,4,5',
    },
  });

  // 8. Default Employee Self-Service (ESS) Account
  const employeeRole = roles.find((r) => r.name === 'EMPLOYEE');
  let employeeUser = await prisma.user.findUnique({
    where: { email: 'employee@hr.local' },
  });
  if (!employeeUser) {
    employeeUser = await prisma.user.create({
      data: {
        email: 'employee@hr.local',
        password: defaultPassword,
        isActive: true,
      },
    });
    console.log('Created user: employee@hr.local');
  }

  if (employeeRole) {
    await prisma.userRole.upsert({
      where: {
        userId_roleId: {
          userId: employeeUser.id,
          roleId: employeeRole.id,
        },
      },
      update: {},
      create: {
        userId: employeeUser.id,
        roleId: employeeRole.id,
      },
    });
  }

  let defaultEmp = await prisma.employee.findUnique({
    where: { email: 'employee@hr.local' },
  });
  if (!defaultEmp) {
    const existingCode = await prisma.employee.findUnique({
      where: { employeeId: 'EMP-ESS-001' },
    });
    const employeeId = existingCode ? `EMP-ESS-${Date.now().toString().slice(-4)}` : 'EMP-ESS-001';

    defaultEmp = await prisma.employee.create({
      data: {
        employeeId,
        firstName: 'Alice',
        lastName: 'Smith',
        email: 'employee@hr.local',
        phone: '+1-555-0199',
        departmentId: deptEng.id,
        positionId: posEng.id,
        userId: employeeUser.id,
        status: 'ACTIVE',
        onboardingStatus: 'ACTIVE',
        hireDate: new Date('2026-01-15'),
      },
    });
    console.log(`Created default employee profile (${defaultEmp.employeeId}) for employee@hr.local`);
  } else if (!defaultEmp.userId) {
    defaultEmp = await prisma.employee.update({
      where: { id: defaultEmp.id },
      data: { userId: employeeUser.id, status: 'ACTIVE' },
    });
  }

  // Compensation
  await prisma.employeeCompensation.upsert({
    where: { employeeId: defaultEmp.id },
    update: {},
    create: {
      employeeId: defaultEmp.id,
      basicSalary: 5500,
      currency: 'USD',
      effectiveDate: new Date('2026-01-15'),
      status: 'ACTIVE',
    },
  });

  // Leave Balances
  const currentYear = new Date().getFullYear();
  await prisma.leaveBalance.upsert({
    where: {
      employeeId_leaveTypeId_year: {
        employeeId: defaultEmp.id,
        leaveTypeId: ltAnnual.id,
        year: currentYear,
      },
    },
    update: {},
    create: {
      employeeId: defaultEmp.id,
      leaveTypeId: ltAnnual.id,
      year: currentYear,
      balance: 15,
      used: 0,
    },
  });

  // Shift assignment
  await prisma.employeeShift.upsert({
    where: { employeeId: defaultEmp.id },
    update: { shiftId: standardShift.id },
    create: {
      employeeId: defaultEmp.id,
      shiftId: standardShift.id,
      startDate: new Date('2026-01-15'),
    },
  });
  console.log('Seeded master departments, positions, leave types, and default employee account.');
}


main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
