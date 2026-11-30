import { DataScope } from "@/generated/prisma/enums";

/**
 * Authoritative permission catalog for all delivered phases.
 *
 * Permission codes are `module.resource.action` strings and are persisted in
 * the database (table `permissions`). The same catalog is used by the seed
 * script, server guards and the admin UI, so a code can never drift.
 *
 * This module is intentionally free of server-only imports so that navigation
 * configuration, client components and unit tests can share the definitions.
 */
export interface PermissionDefinition {
  code: string;
  name: string;
  description: string;
  module: string;
  action: string;
}

export const PERMISSIONS = [
  {
    code: "dashboard.view",
    name: "ดูแดชบอร์ด",
    description: "เข้าถึงแดชบอร์ดและข้อมูลสรุปภาพรวม",
    module: "dashboard",
    action: "view",
  },
  {
    code: "profile.view",
    name: "ดูข้อมูลส่วนตัว",
    description: "ดูข้อมูลบัญชีและประวัติการเข้าสู่ระบบของตนเอง",
    module: "profile",
    action: "view",
  },
  {
    code: "profile.update",
    name: "แก้ไขข้อมูลส่วนตัว",
    description: "แก้ไขข้อมูลส่วนตัวและเปลี่ยนรหัสผ่านของตนเอง",
    module: "profile",
    action: "update",
  },
  {
    code: "system.users.read",
    name: "ดูรายการผู้ใช้",
    description: "ดูรายการและรายละเอียดผู้ใช้งานระบบ",
    module: "system.users",
    action: "read",
  },
  {
    code: "system.users.create",
    name: "สร้างผู้ใช้",
    description: "สร้างบัญชีผู้ใช้งานใหม่",
    module: "system.users",
    action: "create",
  },
  {
    code: "system.users.update",
    name: "แก้ไขผู้ใช้",
    description: "แก้ไขข้อมูลโปรไฟล์และสถานะบัญชีผู้ใช้",
    module: "system.users",
    action: "update",
  },
  {
    code: "system.users.assign_roles",
    name: "กำหนดบทบาทผู้ใช้",
    description: "กำหนด/ถอดบทบาทและขอบเขตข้อมูลของผู้ใช้",
    module: "system.users",
    action: "assign_roles",
  },
  {
    code: "system.users.reset_password",
    name: "ตั้งรหัสผ่านใหม่แทนผู้ใช้",
    description: "ตั้งรหัสผ่านชั่วคราวหรือสร้างลิงก์ตั้งรหัสผ่านใหม่",
    module: "system.users",
    action: "reset_password",
  },
  {
    code: "system.roles.read",
    name: "ดูบทบาทและสิทธิ์",
    description: "ดูรายการบทบาทและสิทธิ์การใช้งาน",
    module: "system.roles",
    action: "read",
  },
  {
    code: "system.roles.create",
    name: "สร้างบทบาท",
    description: "สร้างบทบาทใหม่และกำหนดสิทธิ์",
    module: "system.roles",
    action: "create",
  },
  {
    code: "system.roles.update",
    name: "แก้ไขบทบาท",
    description: "แก้ไขชื่อ คำอธิบาย และสิทธิ์ของบทบาท",
    module: "system.roles",
    action: "update",
  },
  {
    code: "system.roles.assign_permissions",
    name: "กำหนดสิทธิ์ของบทบาท",
    description: "เลือกสิทธิ์ที่บทบาทได้รับ",
    module: "system.roles",
    action: "assign_permissions",
  },
  {
    code: "system.roles.delete",
    name: "ลบบทบาท",
    description: "ลบบทบาทที่ไม่ได้ใช้งานและไม่ใช่บทบาทระบบ",
    module: "system.roles",
    action: "delete",
  },
  {
    code: "system.audit.read",
    name: "ดูบันทึกการตรวจสอบ",
    description: "ดู Audit Log ของการเปลี่ยนแปลงสำคัญ",
    module: "system.audit",
    action: "read",
  },
  {
    code: "system.login_history.read",
    name: "ดูประวัติการเข้าสู่ระบบ",
    description: "ดูประวัติการเข้าสู่ระบบของผู้ใช้ทั้งหมด",
    module: "system.login_history",
    action: "read",
  },
  {
    code: "system.settings.manage",
    name: "ตั้งค่าระบบและการแจ้งเตือน",
    description: "เปิด-ปิดอีเมลแจ้งเตือน กำหนดวันเตือนล่วงหน้า และดูสถานะงานพื้นหลัง",
    module: "system.settings",
    action: "manage",
  },
  {
    code: "system.api_tokens.manage",
    name: "จัดการโทเค็น API",
    description: "ออกและเพิกถอนโทเค็นสำหรับระบบภายนอก",
    module: "system.api_tokens",
    action: "manage",
  },
  {
    code: "system.health.read",
    name: "ดูสถานะระบบ",
    description: "ดูสถานะฐานข้อมูล Redis และข้อมูลสุขภาพระบบ",
    module: "system.health",
    action: "read",
  },
  {
    code: "organization.departments.read",
    name: "ดูหน่วยงาน",
    description: "ดูโครงสร้างหน่วยงานและลำดับชั้น",
    module: "organization.departments",
    action: "read",
  },
  {
    code: "organization.departments.create",
    name: "สร้างหน่วยงาน",
    description: "เพิ่มหน่วยงานใหม่ในโครงสร้างองค์กร",
    module: "organization.departments",
    action: "create",
  },
  {
    code: "organization.departments.update",
    name: "แก้ไขหน่วยงาน",
    description: "แก้ไขชื่อ/รหัส/ลำดับชั้นของหน่วยงาน",
    module: "organization.departments",
    action: "update",
  },
  {
    code: "organization.departments.delete",
    name: "ลบหน่วยงาน",
    description: "ลบหน่วยงานที่ไม่มีข้อมูลอ้างอิง",
    module: "organization.departments",
    action: "delete",
  },
  {
    code: "organization.positions.read",
    name: "ดูตำแหน่ง",
    description: "ดูรายการตำแหน่งงาน",
    module: "organization.positions",
    action: "read",
  },
  {
    code: "organization.positions.create",
    name: "สร้างตำแหน่ง",
    description: "เพิ่มตำแหน่งงานใหม่",
    module: "organization.positions",
    action: "create",
  },
  {
    code: "organization.positions.update",
    name: "แก้ไขตำแหน่ง",
    description: "แก้ไขข้อมูลตำแหน่งงาน",
    module: "organization.positions",
    action: "update",
  },
  {
    code: "organization.positions.delete",
    name: "ลบตำแหน่ง",
    description: "ลบตำแหน่งที่ไม่มีข้อมูลอ้างอิง",
    module: "organization.positions",
    action: "delete",
  },
  {
    code: "organization.teams.read",
    name: "ดูทีมงาน",
    description: "ดูรายการทีมงานและสมาชิก",
    module: "organization.teams",
    action: "read",
  },
  {
    code: "organization.teams.create",
    name: "สร้างทีมงาน",
    description: "สร้างทีมงานใหม่ภายใต้หน่วยงาน",
    module: "organization.teams",
    action: "create",
  },
  {
    code: "organization.teams.update",
    name: "แก้ไขทีมงาน",
    description: "แก้ไขข้อมูลทีมงาน",
    module: "organization.teams",
    action: "update",
  },
  {
    code: "organization.teams.delete",
    name: "ลบทีมงาน",
    description: "ลบทีมงานที่ไม่มีสมาชิกหรือประวัติอ้างอิง",
    module: "organization.teams",
    action: "delete",
  },
  {
    code: "organization.teams.manage_members",
    name: "จัดการสมาชิกทีม",
    description: "เพิ่ม/ถอดสมาชิกและกำหนดหัวหน้าทีม",
    module: "organization.teams",
    action: "manage_members",
  },
  {
    code: "organization.personnel.read",
    name: "ดูข้อมูลบุคลากร",
    description: "ดูทะเบียนบุคลากรและประวัติการดำรงตำแหน่ง",
    module: "organization.personnel",
    action: "read",
  },
  {
    code: "organization.personnel.create",
    name: "สร้างข้อมูลบุคลากร",
    description: "เพิ่มทะเบียนบุคลากรใหม่",
    module: "organization.personnel",
    action: "create",
  },
  {
    code: "organization.personnel.update",
    name: "แก้ไขข้อมูลบุคลากร",
    description: "แก้ไขข้อมูลบุคลากรและการเชื่อมบัญชีผู้ใช้",
    module: "organization.personnel",
    action: "update",
  },
  {
    code: "organization.personnel.deactivate",
    name: "ปิดสถานะบุคลากร",
    description: "เปลี่ยนสถานะบุคลากรเป็นพ้นสภาพ/ระงับ",
    module: "organization.personnel",
    action: "deactivate",
  },
  {
    code: "organization.personnel.assign",
    name: "มอบหมายหน่วยงาน/ตำแหน่ง",
    description: "กำหนดหน่วยงานและตำแหน่งของบุคลากรพร้อมเก็บประวัติ",
    module: "organization.personnel",
    action: "assign",
  },
  {
    code: "system.fiscal_years.read",
    name: "ดูปีงบประมาณ",
    description: "ดูรายการปีงบประมาณที่ตั้งค่าไว้",
    module: "system.fiscal_years",
    action: "read",
  },
  {
    code: "system.fiscal_years.manage",
    name: "จัดการปีงบประมาณ",
    description: "สร้าง/แก้ไข/กำหนดปีงบประมาณปัจจุบัน",
    module: "system.fiscal_years",
    action: "manage",
  },
  {
    code: "system.master_data.read",
    name: "ดูข้อมูลหลักกลาง",
    description: "ดูหมวดหมู่และรายการข้อมูลหลักของระบบ",
    module: "system.master_data",
    action: "read",
  },
  {
    code: "system.master_data.manage",
    name: "จัดการข้อมูลหลักกลาง",
    description: "สร้าง/แก้ไข/ปิดใช้งานข้อมูลหลักกลาง",
    module: "system.master_data",
    action: "manage",
  },
  {
    code: "work.plans.read",
    name: "ดูแผนงาน",
    description: "ดูแผนงานในขอบเขตข้อมูล",
    module: "work.plans",
    action: "read",
  },
  {
    code: "work.plans.manage",
    name: "จัดการแผนงาน",
    description: "สร้าง แก้ไข และเปลี่ยนสถานะแผนงาน",
    module: "work.plans",
    action: "manage",
  },
  {
    code: "work.projects.read",
    name: "ดูโครงการ",
    description: "ดูโครงการและความคืบหน้า",
    module: "work.projects",
    action: "read",
  },
  {
    code: "work.projects.manage",
    name: "จัดการโครงการ",
    description: "สร้าง แก้ไข และเปลี่ยนสถานะโครงการ",
    module: "work.projects",
    action: "manage",
  },
  {
    code: "work.tasks.read",
    name: "ดูงานและภารกิจ",
    description: "ดูงานในขอบเขตข้อมูลและงานที่เกี่ยวข้อง",
    module: "work.tasks",
    action: "read",
  },
  {
    code: "work.tasks.create",
    name: "สร้างงาน",
    description: "สร้างงานและภารกิจ",
    module: "work.tasks",
    action: "create",
  },
  {
    code: "work.tasks.update",
    name: "แก้ไขและยกเลิกงาน",
    description: "แก้ไขรายละเอียด งานที่ต้องทำก่อน และยกเลิกงาน",
    module: "work.tasks",
    action: "update",
  },
  {
    code: "work.tasks.assign",
    name: "มอบหมายงาน",
    description: "กำหนดผู้รับผิดชอบและผู้รับผิดชอบหลัก",
    module: "work.tasks",
    action: "assign",
  },
  {
    code: "work.tasks.report",
    name: "ปฏิบัติงาน",
    description: "รายงานความคืบหน้า แนบหลักฐาน และส่งงานที่ได้รับมอบหมาย",
    module: "work.tasks",
    action: "report",
  },
  {
    code: "work.tasks.comment",
    name: "แสดงความคิดเห็นในงาน",
    description: "บันทึกความคิดเห็นในงานที่มองเห็น",
    module: "work.tasks",
    action: "comment",
  },
  {
    code: "work.tasks.review",
    name: "ตรวจและอนุมัติงาน",
    description: "ตรวจ อนุมัติ หรือส่งงานกลับแก้ไขภายในขอบเขตข้อมูล",
    module: "work.tasks",
    action: "review",
  },
  {
    code: "work.workflows.manage",
    name: "ตั้งค่าขั้นตอนอนุมัติ",
    description: "สร้างและแก้ไขขั้นตอนการอนุมัติงาน",
    module: "work.workflows",
    action: "manage",
  },
  {
    code: "helpdesk.tickets.create",
    name: "แจ้งเรื่องบริการ",
    description: "แจ้งปัญหา ติดตาม และยืนยันผลเรื่องของตนเอง",
    module: "helpdesk.tickets",
    action: "create",
  },
  {
    code: "helpdesk.tickets.read",
    name: "ดูเรื่องแจ้งบริการ",
    description: "ดูเรื่องแจ้งบริการในขอบเขตข้อมูล",
    module: "helpdesk.tickets",
    action: "read",
  },
  {
    code: "helpdesk.tickets.work",
    name: "ปฏิบัติงาน Helpdesk",
    description: "ดำเนินการเรื่องที่ได้รับมอบหมาย",
    module: "helpdesk.tickets",
    action: "work",
  },
  {
    code: "helpdesk.tickets.manage",
    name: "จัดการ Helpdesk",
    description: "คัดกรอง มอบหมาย ยกระดับ และยกเลิกเรื่อง",
    module: "helpdesk.tickets",
    action: "manage",
  },
  {
    code: "helpdesk.config.manage",
    name: "ตั้งค่า Helpdesk",
    description: "จัดการหมวดหมู่เรื่องแจ้งและ SLA",
    module: "helpdesk.config",
    action: "manage",
  },
  {
    code: "assets.registry.read",
    name: "ดูทะเบียนทรัพย์สิน",
    description: "ดูทรัพย์สินไอทีและรายงานในขอบเขตข้อมูล",
    module: "assets.registry",
    action: "read",
  },
  {
    code: "assets.registry.manage",
    name: "จัดการทะเบียนทรัพย์สิน",
    description: "ขึ้นทะเบียน แก้ไข และเปลี่ยนสถานะทรัพย์สิน",
    module: "assets.registry",
    action: "manage",
  },
  {
    code: "assets.registry.transfer",
    name: "โอนย้ายทรัพย์สิน",
    description: "โอนหน่วยงาน สถานที่ และผู้ถือครอง",
    module: "assets.registry",
    action: "transfer",
  },
  {
    code: "assets.maintenance.manage",
    name: "จัดการซ่อมบำรุงทรัพย์สิน",
    description: "บันทึกและปิดรายการซ่อมบำรุง",
    module: "assets.maintenance",
    action: "manage",
  },
  {
    code: "assets.reference.manage",
    name: "ตั้งค่าหมวดและสถานที่ทรัพย์สิน",
    description: "จัดการหมวดหมู่และสถานที่ทรัพย์สิน",
    module: "assets.reference",
    action: "manage",
  },
  {
    code: "labs.rooms.read",
    name: "ดูห้องปฏิบัติการ",
    description: "ดูทะเบียนห้อง เครื่อง การตรวจ และการใช้งาน",
    module: "labs.rooms",
    action: "read",
  },
  {
    code: "labs.rooms.manage",
    name: "จัดการห้องปฏิบัติการ",
    description: "จัดการทะเบียนห้องและติดตั้งหรือถอดเครื่อง",
    module: "labs.rooms",
    action: "manage",
  },
  {
    code: "labs.rooms.inspect",
    name: "ตรวจและบันทึกการใช้ห้อง",
    description: "บันทึกผลตรวจห้องและการใช้งาน",
    module: "labs.rooms",
    action: "inspect",
  },
  {
    code: "infrastructure.systems.read",
    name: "ดูทะเบียนโครงสร้างพื้นฐาน",
    description: "ดูระบบ เครือข่าย IP และเหตุขัดข้อง",
    module: "infrastructure.systems",
    action: "read",
  },
  {
    code: "infrastructure.systems.manage",
    name: "จัดการโครงสร้างพื้นฐาน",
    description: "จัดการทะเบียนระบบ IP และการบำรุงรักษา",
    module: "infrastructure.systems",
    action: "manage",
  },
  {
    code: "infrastructure.incidents.report",
    name: "บันทึกเหตุขัดข้อง",
    description: "บันทึกเหตุขัดข้องและความคืบหน้า",
    module: "infrastructure.incidents",
    action: "report",
  },
  {
    code: "infrastructure.incidents.manage",
    name: "จัดการเหตุขัดข้อง",
    description: "แก้ไข ปิด และยกเลิกเหตุขัดข้อง",
    module: "infrastructure.incidents",
    action: "manage",
  },
  {
    code: "budget.plans.read",
    name: "ดูงบประมาณ",
    description: "ดูแผนงบประมาณ รายการ และสรุปยอดในขอบเขตข้อมูล",
    module: "budget.plans",
    action: "read",
  },
  {
    code: "budget.plans.manage",
    name: "จัดการแผนงบประมาณ",
    description: "วางแผน จัดสรร โอน เปลี่ยนสถานะ และยกเลิกการเบิกจ่าย",
    module: "budget.plans",
    action: "manage",
  },
  {
    code: "budget.expenditures.record",
    name: "บันทึกการเบิกจ่าย",
    description: "บันทึกรายการเบิกจ่ายงบประมาณ",
    module: "budget.expenditures",
    action: "record",
  },
  {
    code: "budget.categories.manage",
    name: "ตั้งค่าหมวดรายจ่าย",
    description: "จัดการหมวดรายจ่ายงบประมาณ",
    module: "budget.categories",
    action: "manage",
  },
  {
    code: "workload.records.record",
    name: "บันทึกภาระงานของตนเอง",
    description: "บันทึก แนบหลักฐาน และส่งภาระงานของตนเอง",
    module: "workload.records",
    action: "record",
  },
  {
    code: "workload.records.read",
    name: "ดูภาระงานของผู้อื่น",
    description: "ดูบันทึกและรายงานภาระงานในขอบเขตข้อมูล",
    module: "workload.records",
    action: "read",
  },
  {
    code: "workload.records.verify",
    name: "ตรวจรับภาระงาน",
    description: "ตรวจหลักฐานและรับรองภาระงานในขอบเขตข้อมูล",
    module: "workload.records",
    action: "verify",
  },
  {
    code: "workload.config.manage",
    name: "ตั้งค่าเกณฑ์และรอบประเมินภาระงาน",
    description: "จัดการลำดับชั้นภาระงานและรอบประเมิน",
    module: "workload.config",
    action: "manage",
  },
  {
    code: "calendar.events.read",
    name: "ดูปฏิทินกลาง",
    description: "ดูกิจกรรม ตารางเวร และปฏิทินรวม",
    module: "calendar.events",
    action: "read",
  },
  {
    code: "calendar.events.manage",
    name: "จัดการกิจกรรม",
    description: "สร้าง แก้ไข และยกเลิกกิจกรรมในปฏิทิน",
    module: "calendar.events",
    action: "manage",
  },
  {
    code: "calendar.duties.manage",
    name: "จัดตารางเวร",
    description: "จัดและยกเลิกเวรปฏิบัติงานในขอบเขตข้อมูล",
    module: "calendar.duties",
    action: "manage",
  },
  {
    code: "maintenance.schedules.read",
    name: "ดูแผนบำรุงรักษา",
    description: "ดูแผนและรอบบำรุงรักษาเชิงป้องกัน",
    module: "maintenance.schedules",
    action: "read",
  },
  {
    code: "maintenance.schedules.manage",
    name: "จัดการแผนบำรุงรักษา",
    description: "สร้าง แก้ไข สิ้นสุดแผน และข้ามรอบ",
    module: "maintenance.schedules",
    action: "manage",
  },
  {
    code: "maintenance.schedules.perform",
    name: "บันทึกผลบำรุงรักษา",
    description: "บันทึกผลรอบบำรุงรักษาที่ตนรับผิดชอบ",
    module: "maintenance.schedules",
    action: "perform",
  },
  {
    code: "kpi.config.manage",
    name: "ตั้งค่าตัวชี้วัด",
    description: "จัดการหมวด ตัวชี้วัด และรอบรายงาน KPI",
    module: "kpi.config",
    action: "manage",
  },
  {
    code: "kpi.targets.manage",
    name: "กำหนดค่าเป้าหมาย KPI",
    description: "กำหนดและแก้ไขค่าเป้าหมายในขอบเขตข้อมูล",
    module: "kpi.targets",
    action: "manage",
  },
  {
    code: "kpi.results.record",
    name: "บันทึกผล KPI",
    description: "บันทึกผลของตัวชี้วัดที่กรอกเอง",
    module: "kpi.results",
    action: "record",
  },
  {
    code: "kpi.results.confirm",
    name: "ยืนยันผล KPI",
    description: "ยืนยันและเปิดกลับผล KPI",
    module: "kpi.results",
    action: "confirm",
  },
  {
    code: "kpi.reports.read",
    name: "ดูผลตัวชี้วัด",
    description: "ดูผลและรายงาน KPI",
    module: "kpi.reports",
    action: "read",
  },
  {
    code: "reports.executive.view",
    name: "ดูแดชบอร์ดผู้บริหาร",
    description: "ดูแดชบอร์ดและรายงานผู้บริหาร",
    module: "reports.executive",
    action: "view",
  },
  {
    code: "reports.operational.view",
    name: "ดูรายงานปฏิบัติการ",
    description: "ดูรายงานจากข้อมูลที่มีสิทธิ์เห็น",
    module: "reports.operational",
    action: "view",
  },
  {
    code: "reports.export",
    name: "ดาวน์โหลดรายงาน",
    description: "ดาวน์โหลดรายงานเป็น Excel และ PDF",
    module: "reports",
    action: "export",
  },
] as const satisfies readonly PermissionDefinition[];

export type PermissionCode = (typeof PERMISSIONS)[number]["code"];

export const ALL_PERMISSION_CODES: readonly PermissionCode[] = PERMISSIONS.map(
  (permission) => permission.code,
);

const permissionCodeSet: ReadonlySet<string> = new Set(ALL_PERMISSION_CODES);

export function isPermissionCode(value: string): value is PermissionCode {
  return permissionCodeSet.has(value);
}

/**
 * Supports exact grants, the global wildcard `*`, and module wildcards such as
 * `system.users.*`. Wildcards are only ever evaluated server-side against
 * permissions loaded from the database — never against client input.
 */
export function hasPermission(
  granted: readonly string[],
  required: PermissionCode | string,
): boolean {
  if (granted.includes("*") || granted.includes(required)) {
    return true;
  }

  const separator = required.lastIndexOf(".");
  if (separator <= 0) {
    return false;
  }

  return granted.includes(`${required.slice(0, separator)}.*`);
}

export function hasAnyPermission(
  granted: readonly string[],
  required: readonly (PermissionCode | string)[],
): boolean {
  return required.some((code) => hasPermission(granted, code));
}

export function hasAllPermissions(
  granted: readonly string[],
  required: readonly (PermissionCode | string)[],
): boolean {
  return required.every((code) => hasPermission(granted, code));
}

/** Data scope precedence: SELF ⊂ TEAM ⊂ DEPARTMENT ⊂ ALL. */
export const DATA_SCOPE_RANK: Readonly<Record<DataScope, number>> = {
  [DataScope.SELF]: 1,
  [DataScope.TEAM]: 2,
  [DataScope.DEPARTMENT]: 3,
  [DataScope.ALL]: 4,
};

export const DATA_SCOPE_LABELS: Readonly<Record<DataScope, string>> = {
  [DataScope.ALL]: "ทั้งระบบ",
  [DataScope.DEPARTMENT]: "ระดับหน่วยงาน",
  [DataScope.TEAM]: "ระดับทีม",
  [DataScope.SELF]: "เฉพาะตนเอง",
};

export function isScopeAtLeast(actual: DataScope, required: DataScope): boolean {
  return DATA_SCOPE_RANK[actual] >= DATA_SCOPE_RANK[required];
}

/**
 * Resolves the effective scope from every role assignment. A user with several
 * roles receives the broadest scope granted by any of them.
 */
export function strongestScope(scopes: readonly DataScope[]): DataScope {
  return scopes.reduce<DataScope>(
    (strongest, scope) => (DATA_SCOPE_RANK[scope] > DATA_SCOPE_RANK[strongest] ? scope : strongest),
    DataScope.SELF,
  );
}
