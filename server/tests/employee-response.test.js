import test from 'node:test';
import assert from 'node:assert/strict';
import { employeeResponse, employeeResponses } from '../src/utils/employee-response.js';

const employee = {
  id: 1, firstName: 'Asha', lastName: 'Rao', employeeCode: 'EMP-001',
  email: 'asha@example.test', phone: '555-0100', dateOfBirth: '1990-01-01',
  address: 'Private address', salary: 50000, emergencyContactName: 'Contact',
  emergencyContactRelation: 'Family', emergencyContactPhone: '555-0101',
  department: 'Service', designation: 'Associate', status: 'ACTIVE',
};

test('staff employee responses omit personal and compensation fields', () => {
  const response = employeeResponse(employee, 'STAFF');
  for (const field of ['email', 'phone', 'dateOfBirth', 'address', 'salary', 'emergencyContactName', 'emergencyContactRelation', 'emergencyContactPhone']) {
    assert.equal(Object.hasOwn(response, field), false, `${field} should be private for STAFF`);
  }
  assert.equal(response.firstName, 'Asha');
  assert.equal(response.department, 'Service');
});

test('manager employee responses omit salary and private personal details', () => {
  const response = employeeResponse(employee, 'MANAGER');
  for (const field of ['salary', 'dateOfBirth', 'address', 'emergencyContactName', 'emergencyContactRelation', 'emergencyContactPhone']) assert.equal(Object.hasOwn(response, field), false);
  assert.equal(response.email, employee.email);
  assert.equal(response.phone, employee.phone);
});

test('owner employee responses retain the full record', () => {
  assert.deepEqual(employeeResponse(employee, 'OWNER'), employee);
});

test('employee list response applies the same role policy to each record', () => {
  assert.equal(employeeResponses([employee], 'STAFF')[0].salary, undefined);
});
