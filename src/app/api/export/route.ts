import { NextRequest, NextResponse } from 'next/server';

export const runtime = 'nodejs';

// GET /api/export?type=items|achievements|skills
// v0.40.8: Exporta CSVs para análise manual (temporário — remover depois)
export async function GET(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const type = searchParams.get('type');

  if (type === 'items') {
    const { ALL_ITEMS } = await import('@/components/game/itemsData');
    let csv = 'nome;categoria;raridade;funcao;origem_fonte\n';
    for (const item of ALL_ITEMS) {
      const name = (item.name || '').replace(/;/g, ',');
      const desc = (item.description || '').replace(/;/g, ',');
      csv += `${name};${item.category};${item.rarity || ''};${desc};${item.id}\n`;
    }
    return new NextResponse(csv, {
      headers: { 'Content-Type': 'text/csv; charset=utf-8' },
    });
  }

  if (type === 'achievements') {
    const { ACHIEVEMENTS } = await import('@/components/game/achievements');
    let csv = 'id;nome;descricao;icone;cor;oculta\n';
    for (const a of ACHIEVEMENTS) {
      const name = (a.name || '').replace(/;/g, ',');
      const desc = (a.description || '').replace(/;/g, ',');
      csv += `${a.id};${name};${desc};${a.icon};${a.color};${a.hidden ? 'SIM' : 'NAO'}\n`;
    }
    return new NextResponse(csv, {
      headers: { 'Content-Type': 'text/csv; charset=utf-8' },
    });
  }

  if (type === 'skills') {
    const { SKILLS } = await import('@/components/game/skills');
    let csv = 'id;nome;elemento;nivel_requerido;custo_energia;categoria;efeito\n';
    for (const [id, s] of Object.entries(SKILLS)) {
      const name = (s.name || '').replace(/;/g, ',');
      const effectParts: string[] = [];
      const e = s.effect as any;
      if (e.damage) effectParts.push(`dano ${typeof e.damage === 'string' ? e.damage : `${e.damage}x`}`);
      if (e.damageType) effectParts.push(`tipo ${e.damageType}`);
      if (e.heal) effectParts.push(`cura ${(e.heal * 100).toFixed(0)}% HP`);
      if (e.shield) effectParts.push(`escudo ${typeof e.shield === 'string' ? e.shield : e.shield}`);
      if (e.buff) effectParts.push(`buff ${e.buff.stat} +${e.buff.amount} (${e.buff.turns}t)`);
      if (e.debuff) effectParts.push(`debuff ${e.debuff.type} ${Math.round(e.debuff.chance * 100)}% (${e.debuff.turns}t)`);
      if (e.chargeTurns) effectParts.push(`carga ${e.chargeTurns} turno`);
      if (e.extraAttack) effectParts.push('ataque duplo');
      if (e.lifeLeech) effectParts.push(`drenar ${(e.lifeLeech * 100).toFixed(0)}%`);
      if (e.ignoreDefense) effectParts.push(`ignora def ${(e.ignoreDefense * 100).toFixed(0)}%`);
      if (e.reflectDamage) effectParts.push(`reflete ${(e.reflectDamage * 100).toFixed(0)}%`);
      const effect = effectParts.join('; ').replace(/;/g, ',') || '—';
      csv += `${id};${name};${s.element};${s.levelReq};${s.energyCost};${s.category};${effect}\n`;
    }
    return new NextResponse(csv, {
      headers: { 'Content-Type': 'text/csv; charset=utf-8' },
    });
  }

  return NextResponse.json({ error: 'Tipo invalido. Use ?type=items|achievements|skills' }, { status: 400 });
}
