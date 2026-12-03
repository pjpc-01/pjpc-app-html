import { useState, useCallback, useEffect, useRef } from "react";
import { useAuth } from "@/contexts/pocketbase-auth-context";
import { getPocketBase } from "@/lib/pocketbase";

export interface FeeItem {
  id: string;
  name: string;
  amount: number;
  active: boolean;
  quantity?: number;
}

export interface StudentAdjustment {
  discount: number;
  six_month_pay?: boolean;    // 是否走半年缴           // discount value (RM or % depending on discount_type)
  discount_type: 'amount' | 'percent'; // how to interpret discount
  six_month_fee_ids: string[]; // fee item IDs for 6-month prepay
  six_month_pay_rate: number; // discount value (RM or % depending on six_month_pay_rate_type)
  six_month_pay_rate_type: 'amount' | 'percent'; // how to interpret six_month_pay_rate
}

export interface StudentFee {
  id: string;
  students: string;      // student id (relation)
  fee_items: FeeItem[];  // fee items as parsed array
  totalAmount: number;
  status: string;        // 'pending' | 'paid' | 'overdue' | ...
  discount: number;
  discount_type?: 'amount' | 'percent';
  six_month_pay?: boolean;   // backward compat — use six_month_fee_ids
  six_month_fee_ids?: string[];
  six_month_pay_rate: number;
  six_month_pay_rate_type?: 'amount' | 'percent';
  expand?: {
    students?: {
      id: string;
      name: string;
    };
  };
}

export function useStudentFees() {
  const [studentFees, setStudentFees] = useState<StudentFee[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Local state for editing - saved to PocketBase when edit mode is exited
  const [localFeeAssignments, setLocalFeeAssignments] = useState<Map<string, Set<string>>>(new Map());
  // Per-student adjustments: discount / six_month_pay / six_month_pay_rate
  const [localAdjustments, setLocalAdjustments] = useState<Map<string, StudentAdjustment>>(new Map());
  const [isEditMode, setIsEditMode] = useState(false);

  // Map: studentId → StudentFee record (for quick lookup)
  const [feeByStudentId, setFeeByStudentId] = useState<Map<string, StudentFee>>(new Map());

  const isMountedRef = useRef(true);
  const pbRef = useRef<any>(null);

  const { user, connectionStatus } = useAuth();
  const [pb, setPb] = useState<any>(null)
  // 稳定的布尔依赖：pb 是对象，每次 new 实例都会换身份 → 会让下面的拉取 effect 空转
  const pbReady = !!pb;

  const debugLog = useCallback((message: string, data?: any) => {
    const timestamp = new Date().toISOString().split('T')[1].split('.')[0];
    console.log(`🔍 [StudentFees] [${timestamp}] ${message}`, data || '');
  }, []);

  // Initialize PocketBase instance when user is authenticated
  useEffect(() => {
    const initializePocketBase = async () => {
      if (user && connectionStatus === 'connected') {
        try {
          const pocketbaseInstance = await getPocketBase();
          pbRef.current = pocketbaseInstance;
          setPb(pocketbaseInstance);
          debugLog('✅ PocketBase instance initialized');
        } catch (error) {
          debugLog('❌ Failed to initialize PocketBase:', error);
        }
      }
    };
    initializePocketBase();
  }, [user, connectionStatus, debugLog]);

  // Safe JSON parser
  const safeParse = useCallback((data: any): FeeItem[] => {
    if (!data) return [];
    if (Array.isArray(data)) return data as FeeItem[];
    if (typeof data === 'string') {
      try {
        const parsed = JSON.parse(data);
        return Array.isArray(parsed) ? parsed : [];
      } catch {
        return [];
      }
    }
    return [];
  }, []);

  // Load all student fee records
  const fetchStudentFees = useCallback(async () => {
    const pbInstance = pbRef.current;
    if (!pbInstance) return;

    setLoading(true);
    setError(null);

    try {
      const studentFeesData = await pbInstance.collection("student_fees").getFullList({
        expand: "students",
      });

      if (!isMountedRef.current) return;

      const processedData: StudentFee[] = studentFeesData.map((record: any) => ({
        id: record.id,
        students: record.students || record.student_id,
        fee_items: safeParse(record.fee_items),
        totalAmount: record.totalAmount || 0,
        status: record.status || 'pending',
        discount: record.discount || 0,
        discount_type: record.discount_type || 'amount',
        six_month_pay: record.six_month_pay || false,
        six_month_fee_ids: record.six_month_fee_ids || [],
        six_month_pay_rate: record.six_month_pay_rate || 0,
        six_month_pay_rate_type: record.six_month_pay_rate_type || 'percent',
        expand: record.expand
      }));

      // Build lookup map: studentId → StudentFee record
      const lookupMap = new Map<string, StudentFee>();
      processedData.forEach((sf, idx) => {
        // students 关联字段偶尔是空的（历史数据 / 外部导入只写了 student_id），
        // 空了就退回 student_id，否则这个学生的费用在开票弹窗里一律算成 0。
        if (sf.students) {
          lookupMap.set(sf.students, sf);
        } else {
          const rawId = (studentFeesData[idx] as any)?.student_id
          if (rawId) lookupMap.set(rawId, sf)
        }
      });

      setStudentFees(processedData);
      setFeeByStudentId(lookupMap);
      debugLog(`✅ Loaded ${processedData.length} student fee records`);
    } catch (err: any) {
      debugLog('❌ Error fetching student fees:', err);
      // BUG #2: Do NOT clear local edits on fetch failure. Only surface the
      // error so the user can retry without losing their in-progress work.
      if (isMountedRef.current) {
        setError(`Failed to fetch student fees: ${err.message}`);
      }
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [pbReady, safeParse, debugLog]);

  // Check if a fee is assigned to a student
  const isAssigned = useCallback((studentId: string, feeId: string): boolean => {
    if (isEditMode) {
      // During edit mode, check local assignments
      const studentAssignments = localFeeAssignments.get(studentId);
      return studentAssignments ? studentAssignments.has(feeId) : false;
    } else {
      // View mode: check from PocketBase data by student ID
      const assignment = feeByStudentId.get(studentId);
      if (!assignment) return false;
      return assignment.fee_items.some((item: FeeItem) => item.id === feeId && item.active === true);
    }
  }, [feeByStudentId, localFeeAssignments, isEditMode]);

  /**
   * 按学生取费用明细行 —— 带数量。
   *
   * fee_items 是全局价目表（只有单价，没有每人份数），每人的份数存在
   * student_fees.fee_items 里。开票必须用这个，不能用价目表的单价凑数，
   * 否则餐点 2 份、迟接 11 次会被当成各 1 份（71 变 13）。
   */
  const getStudentFeeLines = useCallback((studentId: string) => {
    const assignment = feeByStudentId.get(studentId)
    if (!assignment) return [] as Array<{ name: string; amount: number; unitPrice: number; quantity: number }>
    return (assignment.fee_items || [])
      .filter((item: FeeItem) => item.active === true)
      .map((item: FeeItem) => {
        const unit = Number(item.amount) || 0
        const qty = Number(item.quantity) || 1
        return { name: item.name || '', amount: unit * qty, unitPrice: unit, quantity: qty }
      })
  }, [feeByStudentId])

  // Get total amount of active fee items for a student (after discount)
  const getStudentAmount = useCallback((studentId: string, allFees?: any[]): number => {
    let baseAmount = 0;
    let discount = 0;
    let discountType: 'amount' | 'percent' = 'amount';
    // Always read from PB fee_items (preserves per-student quantities)
    const assignment = feeByStudentId.get(studentId);
    if (!assignment) {
      // Fallback to edit-mode local assignments
      if (isEditMode && allFees) {
        const studentAssignments = localFeeAssignments.get(studentId);
        if (studentAssignments) {
          baseAmount = allFees
            .filter(fee => studentAssignments.has(fee.id))
            .reduce((total, fee) => total + (fee.amount || 0), 0);
        }
      }
      if (!baseAmount) return 0;
    } else {
      const activeItems = assignment.fee_items.filter((item: FeeItem) => item.active === true);
      baseAmount = activeItems.reduce((total, item: FeeItem) => total + ((item.amount || 0) * (item.quantity || 1)), 0);
    }
    // Prefer local adjustments
    const localAdj = localAdjustments.get(studentId);
    if (localAdj && (localAdj.discount > 0 || localAdj.discount_type !== 'amount')) {
      discount = localAdj.discount;
      discountType = localAdj.discount_type || 'amount';
    } else if (assignment) {
      discount = assignment.discount || 0;
      discountType = assignment.discount_type || 'amount';
    }
    const discountAmount = discountType === 'percent' ? baseAmount * (discount / 100) : discount;
    return Math.max(0, baseAmount - discountAmount);
  }, [feeByStudentId, isEditMode, localFeeAssignments, localAdjustments]);

  // Assign a fee to a student (local state only during edit mode)
  const assignFeeToStudent = useCallback(async (studentId: string, feeId: string) => {
    setLocalFeeAssignments(prev => {
      const newMap = new Map(prev);
      const studentAssignments = new Set(newMap.get(studentId) || []);
      studentAssignments.add(feeId);
      newMap.set(studentId, studentAssignments);
      return newMap;
    });
  }, []);

  // Remove a fee from a student (local state only during edit mode)
  const removeFeeFromStudent = useCallback(async (studentId: string, feeId: string) => {
    setLocalFeeAssignments(prev => {
      const newMap = new Map(prev);
      const studentAssignments = new Set(newMap.get(studentId) || []);
      studentAssignments.delete(feeId);
      newMap.set(studentId, studentAssignments);
      return newMap;
    });
  }, []);

  // Update local discount for a student
  const setLocalDiscount = useCallback((studentId: string, discount: number, discount_type?: 'amount' | 'percent') => {
    setLocalAdjustments(prev => {
      const newMap = new Map(prev);
      const adj: StudentAdjustment = newMap.get(studentId) || { discount: 0, discount_type: 'amount' as const, six_month_fee_ids: [] as string[], six_month_pay_rate: 0, six_month_pay_rate_type: 'percent' as const };
      adj.discount = discount;
      if (discount_type !== undefined) adj.discount_type = discount_type;
      newMap.set(studentId, adj);
      return newMap;
    });
  }, []);

  // Update local six_month_fee_ids for a student
  const setLocalSixMonthFeeIds = useCallback((studentId: string, feeIds: string[]) => {
    setLocalAdjustments(prev => {
      const newMap = new Map(prev);
      const adj: StudentAdjustment = newMap.get(studentId) || { discount: 0, discount_type: 'amount' as const, six_month_fee_ids: [] as string[], six_month_pay_rate: 0, six_month_pay_rate_type: 'percent' as const };
      adj.six_month_fee_ids = feeIds;
      newMap.set(studentId, adj);
      return newMap;
    });
  }, []);

  // Toggle a fee ID in/out of six_month_fee_ids
  const toggleLocalSixMonthFeeId = useCallback((studentId: string, feeId: string) => {
    setLocalAdjustments(prev => {
      const newMap = new Map(prev);
      const adj: StudentAdjustment = newMap.get(studentId) || { discount: 0, discount_type: 'amount' as const, six_month_fee_ids: [] as string[], six_month_pay_rate: 0, six_month_pay_rate_type: 'percent' as const };
      const idx = adj.six_month_fee_ids.indexOf(feeId);
      if (idx >= 0) {
        adj.six_month_fee_ids = [...adj.six_month_fee_ids];
        adj.six_month_fee_ids.splice(idx, 1);
      } else {
        adj.six_month_fee_ids = [...adj.six_month_fee_ids, feeId];
      }
      newMap.set(studentId, adj);
      return newMap;
    });
  }, []);

  // Update local six_month_pay_rate for a student
  const setLocalSixMonthPayRate = useCallback((studentId: string, six_month_pay_rate: number) => {
    setLocalAdjustments(prev => {
      const newMap = new Map(prev);
      const adj: StudentAdjustment = newMap.get(studentId) || { discount: 0, discount_type: 'amount' as const, six_month_fee_ids: [] as string[], six_month_pay_rate: 0, six_month_pay_rate_type: 'percent' as const };
      adj.six_month_pay_rate = six_month_pay_rate;
      newMap.set(studentId, adj);
      return newMap;
    });
  }, []);

  // Update local six_month_pay_rate_type for a student ('amount' | 'percent')
  const setLocalSixMonthPayRateType = useCallback((studentId: string, six_month_pay_rate_type: 'amount' | 'percent') => {
    setLocalAdjustments(prev => {
      const newMap = new Map(prev);
      const adj: StudentAdjustment = newMap.get(studentId) || { discount: 0, discount_type: 'amount' as const, six_month_fee_ids: [] as string[], six_month_pay_rate: 0, six_month_pay_rate_type: 'percent' as const };
      adj.six_month_pay_rate_type = six_month_pay_rate_type;
      newMap.set(studentId, adj);
      return newMap;
    });
  }, []);

  // Get local adjustment for a student (used by UI)
  const getLocalAdjustment = useCallback((studentId: string): StudentAdjustment => {
    return localAdjustments.get(studentId) || { discount: 0, discount_type: 'amount' as const, six_month_fee_ids: [] as string[], six_month_pay_rate: 0, six_month_pay_rate_type: 'percent' as const };
  }, [localAdjustments]);

  // Enter edit mode — initialize local assignments from PocketBase data
  const enterEditMode = useCallback(() => {
    debugLog('🔄 Entering edit mode');

    const initialAssignments = new Map<string, Set<string>>();
    const initialAdjustments = new Map<string, StudentAdjustment>();

    // Initialize from existing PocketBase records
    feeByStudentId.forEach((studentFee, studentId) => {
      const feeIds = new Set<string>();
      if (studentFee.fee_items && Array.isArray(studentFee.fee_items)) {
        studentFee.fee_items.forEach((item: FeeItem) => {
          if (item.active === true) {
            feeIds.add(item.id);
          }
        });
      }
      // Always set the entry (even if empty) so we know this student was loaded
      initialAssignments.set(studentId, feeIds);
      initialAdjustments.set(studentId, {
        discount: studentFee.discount || 0,
        discount_type: (studentFee.discount_type as 'amount' | 'percent') || 'amount',
        six_month_fee_ids: studentFee.six_month_fee_ids || [],
        six_month_pay_rate: studentFee.six_month_pay_rate || 0,
        six_month_pay_rate_type: (studentFee.six_month_pay_rate_type as 'amount' | 'percent') || 'percent',
      });
    });

    setLocalFeeAssignments(initialAssignments);
    setLocalAdjustments(initialAdjustments);
    setIsEditMode(true);
    debugLog(`🔄 Entered edit mode with ${initialAssignments.size} students initialized`);
  }, [feeByStudentId, debugLog]);

  // Toggle a fee across multiple students at once (used by batch mode).
  // Each student's local assignment set is updated in place; students without
  // a prior entry are initialised so the change is captured.
  const setFeeForStudents = useCallback(
    (studentIds: string[], feeId: string, targetState: boolean) => {
      setLocalFeeAssignments(prev => {
        const newMap = new Map(prev);
        studentIds.forEach(id => {
          const feeSet = new Set(newMap.get(id) || []);
          if (targetState) {
            feeSet.add(feeId);
          } else {
            feeSet.delete(feeId);
          }
          newMap.set(id, feeSet);
        });
        return newMap;
      });
    },
    []
  );

  // Save changes to PocketBase.
  // BUG #1: previously the loop bailed out on the first throw inside the for,
  // silently dropping any students that came after the failure and still
  // clearing localFeeAssignments on success of the wrapper. We now collect
  // per-student results so partial failures are surfaced and the editable
  // state is preserved until everything is durably persisted + refreshed.
  // BUG #8: the update branch previously dropped the `status` field, so a
  // record that was already 'paid' stayed 'paid' even when new fee items
  // were added. Now, when assignments change and the existing status is
  // 'paid', it is reset to 'pending' because the outstanding set changed.
  const saveChangesToPocketBase = useCallback(async () => {
    const pbInstance = pbRef.current;
    if (!pbInstance) {
      debugLog('⚠️ PocketBase not initialized, cannot save');
      return {
        savedCount: 0,
        failures: [{ studentId: '__pb__', error: new Error('PocketBase not initialized') }],
      };
    }

    const totalStudents = localFeeAssignments.size;
    debugLog(`🔄 Saving changes to PocketBase, ${totalStudents} students`);

    if (totalStudents === 0) {
      debugLog('🔄 No local assignments to save');
      return { savedCount: 0, failures: [] as { studentId: string; error: any }[] };
    }

    const failures: { studentId: string; error: any }[] = [];
    let savedCount = 0;

    // Get all fees to calculate amounts (load once, share across students)
    let allFees: any[];
    try {
      allFees = await pbInstance.collection("fee_items").getFullList();
      debugLog(`🔄 Loaded ${allFees.length} fee items for calculation`);
    } catch (err: any) {
      debugLog('❌ Could not load fee_items for amount calculation:', err);
      // Cannot proceed at all — every student fails.
      localFeeAssignments.forEach((_, studentId) => {
        failures.push({ studentId, error: err });
      });
      if (isMountedRef.current) {
        setError(`无法加载费用项目：${err?.message ?? err}。保存已取消，请重试。`);
      }
      return { savedCount: 0, failures };
    }

    // ⚠️ 写之前先全量读一次最新的 student_fees。
    //    原来用内存快照(feeByStudentId)里的 quantity 重建 fee_items ——
    //    只要快照比刚落库的天数旧一步，「退出编辑（保存）」就会把用户刚调好的
    //    天数盖回默认 1。这里用库里的最新值，从根上杜绝覆盖。
    const freshByStudent = new Map<string, any>()
    try {
      const freshRecords = await pbInstance.collection("student_fees").getFullList();
      freshRecords.forEach((r: any) => { if (r?.student_id) freshByStudent.set(r.student_id, r) })
      debugLog(`🔄 Re-read ${freshRecords.length} student_fees records before writing`);
    } catch (err) {
      debugLog('⚠️ Could not re-read student_fees before writing; falling back to in-memory copy:', err);
    }

    // Process each student's assignments individually so a single failure
    // does not abort the rest of the batch.
    // ① 先算好每个学生要写什么，顺手判掉「没改」的。
    //    原来 135 个学生一律逐条串行写一遍 —— 哪怕只动了一个学生，
    //    也要发 135 个请求，每个还要等代理补审计，一次保存要等好几分钟。
    type SaveJob = { studentId: string; kind: 'update' | 'create'; recordId?: string; payload: any; previousStatus?: string }
    const jobs: SaveJob[] = []
    let unchanged = 0

    for (const [studentId, feeIds] of localFeeAssignments) {
      const existingRecord = freshByStudent.get(studentId) || feeByStudentId.get(studentId);
      const rawExisting = existingRecord?.fee_items
      // 全量读回来的 fee_items 是 JSON 字符串；内存快照里已经是数组 —— 两种都要接
      const existingItems: any[] = typeof rawExisting === 'string' ? safeParse(rawExisting) : (rawExisting || [])
      const existingQty: Record<string, number> = {}
      existingItems.forEach((fi: any) => { if (fi.quantity) existingQty[fi.id] = fi.quantity })

      // 合计必须按 单价 × 数量（Meal 3 份、迟接 12 次），否则存下来的
      // totalAmount 会比明细少（沈仁平 989 存成 918 就是这么来的）
      const baseAmount = allFees
        .filter((fee: any) => feeIds.has(fee.id))
        .reduce((total: number, fee: any) => total + (fee.amount || 0) * (existingQty[fee.id] || 1), 0);
      const adj = localAdjustments.get(studentId);
      const discount = adj?.discount || 0;
      const discountType = adj?.discount_type || 'amount';
      const totalAmount = Math.max(0, baseAmount - (discountType === 'percent' ? baseAmount * (discount / 100) : discount));
      const feeItems = allFees
        .filter((fee: any) => feeIds.has(fee.id))
        .map((fee: any) => ({
          id: fee.id,
          name: fee.name,
          amount: fee.amount,
          quantity: existingQty[fee.id] || 1,
          active: true
        }));

      // 跟库里最新值比：勾选集合、数量、金额、折扣全都没变 → 不写
      if (existingRecord) {
        const prevActive = new Set(
          existingItems.filter((i: any) => i.active !== false).map((i: any) => i.id)
        )
        const sameSet = prevActive.size === feeIds.size && Array.from(feeIds).every(id => prevActive.has(id))
        const sameQty = feeItems.every(
          (fi: any) => (existingQty[fi.id] || 1) === ((existingItems.find((x: any) => x.id === fi.id)?.quantity) || 1)
        )
        const sameMoney = Math.abs((Number(existingRecord.totalAmount) || 0) - totalAmount) < 0.005
        const sameAdj =
          (Number(existingRecord.discount) || 0) === (adj?.discount ?? 0) &&
          (existingRecord.discount_type || 'amount') === (adj?.discount_type ?? 'amount') &&
          JSON.stringify(existingRecord.six_month_fee_ids || []) === JSON.stringify(adj?.six_month_fee_ids ?? []) &&
          (Number(existingRecord.six_month_pay_rate) || 0) === (adj?.six_month_pay_rate ?? 0)
        if (sameSet && sameQty && sameMoney && sameAdj) {
          unchanged++
          continue
        }

        // BUG #8: 已付清的记录被改了勾选 → 回到 pending
        const previousStatus = existingRecord.status || 'pending';
        const newStatus = feeItems.length > 0 && previousStatus === 'paid' ? 'pending' : previousStatus;

        jobs.push({
          studentId,
          kind: 'update',
          recordId: existingRecord.id,
          previousStatus,
          payload: {
            fee_items: JSON.stringify(feeItems),
            totalAmount: totalAmount,
            status: newStatus,
            discount: adj?.discount ?? 0,
            discount_type: adj?.discount_type ?? 'amount',
            six_month_fee_ids: adj?.six_month_fee_ids ?? [],
            six_month_pay: adj?.six_month_fee_ids ? adj.six_month_fee_ids.length > 0 : false,
            six_month_pay_rate: adj?.six_month_pay_rate ?? 0,
            six_month_pay_rate_type: adj?.six_month_pay_rate_type ?? 'percent',
          },
        })
      } else {
        jobs.push({
          studentId,
          kind: 'create',
          payload: {
            students: studentId,
            student_id: studentId,
            fee_items: JSON.stringify(feeItems),
            totalAmount: totalAmount,
            status: 'pending',
            assigned_at: new Date().toISOString(),
            discount: adj?.discount ?? 0,
            discount_type: adj?.discount_type ?? 'amount',
            six_month_fee_ids: adj?.six_month_fee_ids ?? [],
            six_month_pay: adj?.six_month_fee_ids ? adj.six_month_fee_ids.length > 0 : false,
            six_month_pay_rate: adj?.six_month_pay_rate ?? 0,
            six_month_pay_rate_type: adj?.six_month_pay_rate_type ?? 'percent',
          },
        })
      }
    }

    debugLog(`🔄 需要写 ${jobs.length} 个学生，未变动跳过 ${unchanged} 个`)

    // ② 并发写（每批 6 个）。逐条串行是之前慢的主因之一。
    const CONCURRENCY = 6
    let cursor = 0
    const runner = async () => {
      while (cursor < jobs.length) {
        const job = jobs[cursor++]
        try {
          if (job.kind === 'update') {
            await pbInstance.collection("student_fees").update(job.recordId, job.payload);
            debugLog(`✅ Updated record for student: ${job.studentId} (status: ${job.previousStatus} → ${job.payload.status})`);
          } else {
            await pbInstance.collection("student_fees").create(job.payload);
            debugLog(`✅ Created new record for student: ${job.studentId}`);
          }
          savedCount++;
        } catch (err: any) {
          debugLog(`❌ Failed saving for student ${job.studentId}:`, err);
          failures.push({ studentId: job.studentId, error: err });
        }
      }
    }
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, jobs.length) }, runner))

    // Only refresh remote data when every record was saved. If anything failed
    // we keep the local edits so the user can retry without losing work, and
    // surface the error message.
    if (failures.length > 0) {
      const failedIds = failures.map(f => f.studentId).join(', ');
      debugLog(`⚠️ Save finished with ${failures.length}/${totalStudents} failures: ${failedIds}`);
      if (isMountedRef.current) {
        setError(`部分保存失败：${failures.length} 条记录未能保存（${failedIds}）。已保存 ${savedCount} 条。请重试未保存的记录。`);
      }
      return { savedCount, failures };
    }

    debugLog(`✅ Successfully saved all ${savedCount} students to PocketBase`);

    // 写已经全部 await 完成，PocketBase 落库后才回响应 —— 不需要再人为等
    if (!isMountedRef.current) return { savedCount, failures: [] };

    // BUG #2: refresh failure must NOT clear localFeeAssignments — keep them
    // so the user can retry. Catch here and report via the failures array
    // using a sentinel student id so callers can distinguish a refresh error.
    try {
      await fetchStudentFees();
      debugLog('📊 Data refresh completed');
    } catch (refreshErr: any) {
      debugLog('❌ Save succeeded but post-save refresh failed:', refreshErr);
      if (isMountedRef.current) {
        setError(`保存成功，但数据刷新失败：${refreshErr?.message ?? refreshErr}。本地编辑已保留，请手动刷新或重试。`);
      }
      return {
        savedCount,
        failures: [{ studentId: '__refresh__', error: refreshErr }],
      };
    }

    return { savedCount, failures: [] };
  }, [pb, localFeeAssignments, feeByStudentId, fetchStudentFees, debugLog]);

  // Exit edit mode and save changes.
  // BUG #5: previously the catch block silently swallowed save failures and
  // still dropped localFeeAssignments, causing silent data loss. Now we
  // inspect the save result: only clear local state and exit edit mode when
  // every record was saved AND the post-save refresh succeeded. On any
  // failure we keep the local edits, surface the error message, and alert
  // the user so they know to retry.
  const exitEditMode = useCallback(async () => {
    debugLog('🔄 Exiting edit mode and saving changes');

    const result = await saveChangesToPocketBase().catch((err: any) => {
      // Defensive: saveChangesToPocketBase should not throw, but guard anyway.
      debugLog('❌ saveChangesToPocketBase threw unexpectedly:', err);
      return { savedCount: 0, failures: [{ studentId: '__unexpected__', error: err }] };
    });

    const totalFailures = result?.failures?.length ?? 0;

    if (totalFailures === 0) {
      // Everything saved and refreshed — safe to discard local edits.
      setIsEditMode(false);
      setLocalFeeAssignments(new Map());
      setLocalAdjustments(new Map());
      debugLog('✅ Successfully exited edit mode');
      return { savedCount: result?.savedCount ?? 0, failures: [] };
    }

    // BUG #5: notify the user instead of failing silently.
    const isRefreshFailure = result?.failures?.some(f => f.studentId === '__refresh__');
    const isPbFailure = result?.failures?.some(f => f.studentId === '__pb__');
    const failedStudentCount =
      result?.failures?.filter(
        f =>
          f.studentId !== '__refresh__' &&
          f.studentId !== '__pb__' &&
          f.studentId !== '__unexpected__'
      ).length ?? 0;

    const message = isRefreshFailure
      ? '保存成功，但服务器数据刷新失败。本地编辑已保留，请手动刷新页面后重试。'
      : isPbFailure
        ? '保存失败：PocketBase 未初始化或不可达。本地编辑已保留，请检查网络后重试。'
        : `保存失败：${failedStudentCount} 条学生记录未能保存。本地编辑已保留，请重试。`;

    debugLog('❌ Staying in edit mode due to save failures:', message);
    if (isMountedRef.current) {
      setError(message);
    }
    // Surface to the user via a blocking alert so it cannot be missed (the
    // in-app error banner is also set above for redundancy).
    if (typeof window !== 'undefined') {
      try {
        window.alert(message);
      } catch {
        /* window may be undefined in SSR — ignore */
      }
    }
    // Keep edit mode + localFeeAssignments so the user can retry.
    return { savedCount: result?.savedCount ?? 0, failures: result?.failures ?? [] };
  }, [debugLog, saveChangesToPocketBase]);

  // Load data on mount and when PocketBase is ready
  useEffect(() => {
    let cancelled = false;

    async function fetchData() {
      // Use ref to get latest pb instance (avoids stale closure in retry)
      const pbInstance = pbRef.current;
      if (!pbInstance) {
        debugLog('⚠️ PocketBase not initialized yet, waiting...');
        return;
      }

      if (!pbInstance.authStore.isValid) {
        debugLog('⚠️ Auth not ready, waiting...');
        return;
      }

      debugLog('✅ Auth ready, starting data fetch');

      try {
        const studentFeesData = await pbInstance.collection("student_fees").getFullList({
          expand: "students",
        });

        if (cancelled) return;

        const processedData: StudentFee[] = studentFeesData.map((record: any) => ({
          id: record.id,
          students: record.students,
          fee_items: safeParse(record.fee_items),
          totalAmount: record.totalAmount || 0,
          status: record.status || 'pending',
          discount: record.discount || 0,
          discount_type: record.discount_type || 'amount',
          six_month_pay: record.six_month_pay || false,
          six_month_fee_ids: record.six_month_fee_ids || [],
          six_month_pay_rate: record.six_month_pay_rate || 0,
          six_month_pay_rate_type: record.six_month_pay_rate_type || 'percent',
          expand: record.expand
        }));

        // Build lookup map
        const lookupMap = new Map<string, StudentFee>();
        processedData.forEach(sf => {
          if (sf.students) {
            lookupMap.set(sf.students, sf);
          }
        });

        if (!cancelled) {
          setStudentFees(processedData);
          setFeeByStudentId(lookupMap);
          setLoading(false);
          setError(null);
          debugLog(`✅ Loaded ${processedData.length} student fee records`);
        }
      } catch (err: any) {
        if (!cancelled) {
          debugLog('❌ Error during fetch:', err);
          setError(`Failed to fetch student fees: ${err.message}`);
          setLoading(false);
        }
      }
    }

    setLoading(true);
    setError(null);
    fetchData();

    return () => {
      cancelled = true;
    };
  }, [pbReady, safeParse, debugLog]);

  // Cleanup on unmount
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  return {
    studentFees,
    feeByStudentId,
    loading,
    error,
    fetchStudentFees,
    upsertStudentFee: saveChangesToPocketBase,
    updateStudentFee: saveChangesToPocketBase,
    createStudentFee: saveChangesToPocketBase,
    deleteStudentFee: () => {},
    isAssigned,
    getStudentAmount,
    getStudentFeeLines,
    calculateStudentTotal: (studentId: string) => getStudentAmount(studentId),
    assignFeeToStudent,
    removeFeeFromStudent,
    setFeeForStudents,
    isEditMode,
    enterEditMode,
    exitEditMode,
    // Per-student adjustments
    setLocalDiscount,
    setLocalSixMonthFeeIds,
    toggleLocalSixMonthFeeId,
    setLocalSixMonthPayRate,
    setLocalSixMonthPayRateType,
    getLocalAdjustment,
  };
}
