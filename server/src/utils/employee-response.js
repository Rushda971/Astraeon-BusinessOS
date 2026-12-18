const privateFields = [
  'email', 'phone', 'dateOfBirth', 'address', 'salary',
  'emergencyContactName', 'emergencyContactRelation', 'emergencyContactPhone',
];

export function employeeResponse(employee, role) {
  if (!employee || role === 'OWNER') return employee;
  const safeEmployee = { ...employee };
  for (const field of privateFields) {
    if (!['MANAGER', 'INVENTORY_MANAGER'].includes(role) || !['email', 'phone'].includes(field)) delete safeEmployee[field];
  }
  return safeEmployee;
}

export function employeeResponses(employees, role) {
  return employees.map((employee) => employeeResponse(employee, role));
}
