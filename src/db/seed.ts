import { db, notifyDataChanged } from './db'
import type { Card, ReviewLog } from '../types'

const now = Date.now()
const DAY = 86400000

function newCardState(): Pick<Card, 'stability' | 'difficulty' | 'last_review' | 'reps' | 'lapses' | 'next_review' | 'mastery' | 'accuracy_recent' | 'flagged' | 'flagged_reason'> {
  return {
    stability: 0, difficulty: 5, last_review: null, reps: 0, lapses: 0, next_review: null,
    mastery: null, accuracy_recent: null, flagged: false, flagged_reason: null,
  }
}

/** 示例数据：微观经济学（有复习历史，薄弱队列立刻有内容）+ 管理学 */
export async function seedDemoData(): Promise<void> {
  const microId = await db.courses.add({
    name: '微观经济学', term: '2026 秋季学期', color: '#2F6B4F', created_at: now - 40 * DAY,
    exam_date: now + 18 * DAY,
  })
  const mgmtId = await db.courses.add({
    name: '管理学', term: '2026 秋季学期', color: '#B07D2B', created_at: now - 38 * DAY,
    exam_date: now + 25 * DAY,
  })

  const m1 = await db.materials.add({
    course_id: microId as number, filename: '微观第1讲 经济学导论.pdf', page_count: 18,
    file_hash: 'demo-micro-1', parse_status: 'done', parsed_at: now - 36 * DAY,
  })
  const m2 = await db.materials.add({
    course_id: microId as number, filename: '微观第2讲 供给与需求.pdf', page_count: 16,
    file_hash: 'demo-micro-2', parse_status: 'done', parsed_at: now - 33 * DAY,
  })
  const m3 = await db.materials.add({
    course_id: microId as number, filename: '微观第3讲 消费者行为.pdf', page_count: 14,
    file_hash: 'demo-micro-3', parse_status: 'done', parsed_at: now - 30 * DAY,
  })
  const g1 = await db.materials.add({
    course_id: mgmtId as number, filename: '管理学第1章 管理概述.pdf', page_count: 22,
    file_hash: 'demo-mgmt-1', parse_status: 'done', parsed_at: now - 32 * DAY,
  })
  const g2 = await db.materials.add({
    course_id: mgmtId as number, filename: '管理学第2章 决策.pdf', page_count: 19,
    file_hash: 'demo-mgmt-2', parse_status: 'error', parsed_at: now - 20 * DAY,
    error_msg: '疑似扫描版：多数页提取文字少于 50 字',
  })

  /* 已复习：给不同 mastery，覆盖薄弱（<60）/未测/已掌握三档 */
  interface SeedRow { chapter: string; front: string; back: string; page: number; excerpt: string; mat: number; course: number; reviewed?: { daysAgo: number; grade: 0 | 1 | 2 | 3; S: number; acc3: number } }

  const micro: SeedRow[] = [
    { chapter: '第1讲 经济学导论', front: '稀缺性（scarcity）的含义？', back: '相对于人类的无限欲望，资源总是有限的。稀缺性是经济学研究的出发点，迫使人们做选择。', page: 3, excerpt: '经济学研究稀缺资源如何配置……稀缺性是经济学的第一前提。', mat: m1 as number, course: microId as number },
    { chapter: '第1讲 经济学导论', front: '什么是机会成本？', back: '为得到某种东西而放弃的其他用途中价值最高的那一个。强调"放弃的最优替代"，而非全部放弃之和。', page: 4, excerpt: '机会成本（opportunity cost）：做出一项选择时所放弃的其他选择中价值最高者。', mat: m1 as number, course: microId as number, reviewed: { daysAgo: 2, grade: 0, S: 1.2, acc3: 0 } },
    { chapter: '第1讲 经济学导论', front: '实证分析与规范分析的区别？', back: '实证分析回答"是什么"，可被事实检验；规范分析回答"应该是什么"，涉及价值判断。例："通胀率是5%"是实证，"政府应控制通胀"是规范。', page: 6, excerpt: '实证表述 vs 规范表述……', mat: m1 as number, course: microId as number, reviewed: { daysAgo: 4, grade: 2, S: 6, acc3: 1 } },
    { chapter: '第1讲 经济学导论', front: '生产可能性边界（PPF）及其含义？', back: '在给定资源与技术下，两种产品最大产量组合的轨迹。曲线向外凸反映机会成本递增；线上为有效率，线内为有闲置。', page: 9, excerpt: 'PPF 向外凸说明……机会成本递增。', mat: m1 as number, course: microId as number, reviewed: { daysAgo: 3, grade: 0, S: 0.9, acc3: 0.33 } },
    { chapter: '第1讲 经济学导论', front: '比较优势与绝对优势的区别？', back: '绝对优势：生产同一种产品的绝对效率更高；比较优势：机会成本更低。贸易的基础是比较优势，即使一方在所有产品上都有绝对优势。', page: 12, excerpt: '比较优势（comparative advantage）按机会成本衡量……', mat: m1 as number, course: microId as number },
    { chapter: '第2讲 供给与需求', front: '需求定律的内容？', back: '其他条件不变时，价格上升需求量减少，价格下降需求量增加——价格与需求量反向变动。注意：是"需求量"沿曲线变动，"需求"变动指整条曲线移动。', page: 2, excerpt: '需求定律：价格与需求量负相关。', mat: m2 as number, course: microId as number, reviewed: { daysAgo: 1, grade: 1, S: 2.2, acc3: 0.67 } },
    { chapter: '第2讲 供给与需求', front: '均衡价格是如何形成的？', back: '市场上供给量与需求量相等时的价格。当实际价格高于均衡，出现过剩、价格下行压力；低于均衡则短缺、价格上行压力，市场自发趋向均衡。', page: 5, excerpt: '均衡价格 P*：Qd = Qs……', mat: m2 as number, course: microId as number, reviewed: { daysAgo: 5, grade: 2, S: 8, acc3: 1 } },
    { chapter: '第2讲 供给与需求', front: '替代品与互补品对需求的影响？', back: '替代品：一种商品涨价使其自身需求减少、替代品需求增加（如牛肉与猪肉）；互补品：一种涨价使两者需求同时减少（如汽车与汽油）。', page: 7, excerpt: '相关商品价格变动……交叉价格效应。', mat: m2 as number, course: microId as number, reviewed: { daysAgo: 2, grade: 0, S: 1.1, acc3: 0.33 } },
    { chapter: '第2讲 供给与需求', front: '需求价格弹性的含义与影响因素？', back: '需求量变动百分比 ÷ 价格变动百分比。影响因素：替代品多寡、支出占比大小、时间长短、必需程度。弹性大于1为富有弹性。', page: 11, excerpt: 'Ed = ΔQ/Q ÷ ΔP/P……', mat: m2 as number, course: microId as number },
    { chapter: '第2讲 供给与需求', front: '支持价格与限制价格各是什么？', back: '支持价格：政府为保护生产者设定的高于均衡的最低价（如农产品），会带来过剩；限制价格：低于均衡的最高价（如房租管制），会带来短缺和黑市。', page: 14, excerpt: '价格管制两种形式……过剩/短缺。', mat: m2 as number, course: microId as number, reviewed: { daysAgo: 3, grade: 3, S: 12, acc3: 1 } },
    { chapter: '第3讲 消费者行为', front: '边际效用递减规律？', back: '其他条件不变时，连续消费同一商品，每新增一单位带来的效用增量逐步下降。它解释了需求曲线向右下方倾斜的个体基础。', page: 3, excerpt: '边际效用 MU 随消费量增加而递减……', mat: m3 as number, course: microId as number, reviewed: { daysAgo: 1, grade: 0, S: 0.8, acc3: 0 } },
    { chapter: '第3讲 消费者行为', front: '无差异曲线的三个特征？', back: '①向右下方倾斜（斜率为负）；②同一平面上任意两条不相交；③凸向原点（边际替代率递减）。离原点越远效用水平越高。', page: 6, excerpt: '无差异曲线性质……MRS 递减。', mat: m3 as number, course: microId as number, reviewed: { daysAgo: 2, grade: 1, S: 1.8, acc3: 0.33 } },
    { chapter: '第3讲 消费者行为', front: '消费者均衡的条件？', back: '在预算约束线上，无差异曲线与预算线相切：MU1/P1 = MU2/P2，即每一元钱花在各商品上的边际效用相等。', page: 9, excerpt: '均衡条件：MUx/Px = MUy/Py……', mat: m3 as number, course: microId as number, reviewed: { daysAgo: 6, grade: 2, S: 7, acc3: 1 } },
    { chapter: '第3讲 消费者行为', front: '收入效应与替代效应的区别？', back: '替代效应：价格变动后沿原无差异曲线的相对价格调整；收入效应：价格变动改变实际购买力带来的数量调整。正常品两者同向，劣等品可能反向。', page: 12, excerpt: 'Slutsky 分解……替代效应与收入效应。', mat: m3 as number, course: microId as number },
    { chapter: '第3讲 消费者行为', front: '恩格尔曲线说明什么？', back: '收入与某一商品需求量之间的关系。食品支出占比随收入上升而下降（恩格尔定律），该占比称恩格尔系数，常用于衡量生活水平。', page: 14, excerpt: '恩格尔定律：食品支出占比随收入递减。', mat: m3 as number, course: microId as number, reviewed: { daysAgo: 4, grade: 2, S: 9, acc3: 1 } },
  ]

  const mgmt: SeedRow[] = [
    { chapter: '第1章 管理概述', front: '管理的四大职能？', back: '计划（设定目标与路径）、组织（分工与资源配置）、领导（激励与指挥）、控制（对照标准纠偏）。四者构成闭环。', page: 5, excerpt: '计划、组织、领导、控制……', mat: g1 as number, course: mgmtId as number, reviewed: { daysAgo: 3, grade: 2, S: 5.5, acc3: 1 } },
    { chapter: '第1章 管理概述', front: '明茨伯格的管理者角色理论？', back: '十大角色分三类：人际（挂名首脑、领导者、联络者）、信息（监听者、传播者、发言人）、决策（企业家、混乱驾驭者、资源分配者、谈判者）。', page: 8, excerpt: 'Mintzberg 十角色三分类……', mat: g1 as number, course: mgmtId as number, reviewed: { daysAgo: 1, grade: 0, S: 1, acc3: 0 } },
    { chapter: '第1章 管理概述', front: '泰勒科学管理的核心主张？', back: '①工作方法科学化（动作研究、标准化）；②科学挑选并培训工人；③差别计件工资制；④计划与执行分离。被誉为科学管理之父。', page: 11, excerpt: 'Taylor 四原则……', mat: g1 as number, course: mgmtId as number },
    { chapter: '第1章 管理概述', front: '效率与效果的区别？', back: '效果（effectiveness）= 做正确的事，达成目标；效率（efficiency）= 正确地做事，投入产出比。管理追求两者兼得。', page: 4, excerpt: '"Doing things right" vs "Doing the right things"。', mat: g1 as number, course: mgmtId as number, reviewed: { daysAgo: 5, grade: 1, S: 3.5, acc3: 0.67 } },
    { chapter: '第2章 决策', front: '有限理性（bounded rationality）？', back: '西蒙提出：人的认知与信息有限，无法穷尽所有方案，只能寻求"满意解"而非"最优解"。决策理论的重要基石。', page: 6, excerpt: 'Herbert Simon：satisficing……', mat: g2 as number, course: mgmtId as number, reviewed: { daysAgo: 2, grade: 1, S: 1.6, acc3: 0.33 } },
    { chapter: '第2章 决策', front: '确定性、风险、不确定性决策的区别？', back: '确定性：结果唯一可知；风险：结果有多种可能但概率已知；不确定性：结果与概率均未知。分别适用不同决策方法。', page: 9, excerpt: '三种决策情境……', mat: g2 as number, course: mgmtId as number },
    { chapter: '第2章 决策', front: '群体决策的主要优缺点？', back: '优点：信息更全、方案更多、合法性更高、执行阻力小；缺点：耗时、从众压力（群体思维）、责任模糊、可能被少数人主导。', page: 13, excerpt: 'groupthink 群体思维……', mat: g2 as number, course: mgmtId as number, reviewed: { daysAgo: 1, grade: 0, S: 0.9, acc3: 0 } },
  ]

  const cardIds: number[] = []
  const logRows: { card_id: number; log: ReviewLog }[] = []

  const insertCards = async (rows: SeedRow[]) => {
    for (const r of rows) {
      const base = newCardState()
      let extra: Partial<Card> = {}
      if (r.reviewed) {
        const rv = r.reviewed
        const last = now - rv.daysAgo * DAY
        // mastery = 50%*R + 50%*近期正确率（与 services/scheduler.ts 同一映射）
        const R = Math.exp(-rv.daysAgo / Math.max(0.5, rv.S))
        const mastery = Math.round(100 * (0.5 * R + 0.5 * rv.acc3) * (rv.grade === 0 ? 0.7 : rv.grade === 1 ? 0.9 : 1))
        extra = {
          stability: rv.S, last_review: last, reps: 3, lapses: rv.grade === 0 ? 1 : 0,
          next_review: last + rv.S * DAY, mastery, accuracy_recent: rv.acc3,
          difficulty: Math.min(10, Math.max(1, 5 + (rv.grade === 0 ? 1.5 : rv.grade === 1 ? 0.4 : -0.2))),
        }
        logRows.push({
          card_id: -1, // 占位，add 后回填
          log: { card_id: -1, grade: rv.grade, is_correct: rv.grade !== 0, mastery_before: null, mastery_after: mastery, reviewed_at: last, session_id: undefined },
        })
      }
      const id = await db.cards.add({
        ...base, ...extra,
        course_id: r.course, material_id: r.mat, chapter: r.chapter,
        front: r.front, back: r.back, page_number: r.page, source_excerpt: r.excerpt,
        created_at: now - 35 * DAY, updated_at: now - 3 * DAY,
      })
      cardIds.push(id as number)
    }
  }

  await insertCards(micro)
  await insertCards(mgmt)

  // 回填复习日志
  let i = 0
  for (const row of logRows) {
    await db.review_logs.add({ ...row.log, card_id: cardIds[i] })
    i++
  }

  // 补充过去 12 周的历史复习记录，让热力图/趋势图一打开就有内容
  const history: ReviewLog[] = []
  for (let daysAgo = 84; daysAgo >= 1; daysAgo--) {
    const weekday = new Date(now - daysAgo * DAY).getDay()
    if (weekday === 0 || weekday === 6) continue // 周末休息
    const count = (daysAgo * 7) % 4 + 1
    for (let k = 0; k < count; k++) {
      const card = cardIds[(daysAgo + k) % cardIds.length]
      history.push({
        card_id: card,
        grade: (k % 4) as 0 | 1 | 2 | 3,
        is_correct: k % 4 !== 0,
        mastery_after: 40 + ((daysAgo * 3 + k * 7) % 55),
        reviewed_at: now - daysAgo * DAY + k * 3600000,
      })
    }
  }
  await db.review_logs.bulkAdd(history)

  // 两张标记卡：一张"没看懂"，一张"卡片有错"
  const unclear = await db.cards.where('course_id').equals(microId as number).filter(c => c.mastery === null).first()
  if (unclear?.id) {
    await db.cards.update(unclear.id, { flagged: true, flagged_reason: 'unclear' })
  }
  const wrongCard = await db.cards.where('course_id').equals(mgmtId as number).filter(c => c.chapter === '第2章 决策' && c.mastery === null).first()
  if (wrongCard?.id) {
    await db.cards.update(wrongCard.id, { flagged: true, flagged_reason: 'wrong' })
  }
  notifyDataChanged()
}
