import type { IAbilityHelper } from '../../../AbilityHelper';
import * as KeywordHelpers from '../../../core/ability/KeywordHelpers';
import type { INonLeaderUnitAbilityRegistrar } from '../../../core/card/AbilityRegistrationInterfaces';
import { NonLeaderUnitCard } from '../../../core/card/NonLeaderUnitCard';
import type { Card } from '../../../core/card/Card';
import { EffectName, KeywordName } from '../../../core/Constants';
import { TextHelper } from '../../../core/utils/TextHelper';
import type { IKeywordProperties, NonParameterKeywordName } from '../../../Interfaces';

// Two copies must not keep a borrowed keyword alive after its last
// independent source leaves. Preserve keywords from upgrades or other effects.
const borrowed = (props: IKeywordProperties) => ({ ...props, borrowedByOppo: true });
type Grant = IKeywordProperties & { borrowedByOppo?: boolean };
function independent(card: Card, keyword: KeywordName) {
    const grants = card.getOngoingEffectValues<Grant | Grant[]>(EffectName.GainKeyword).flat()
        .filter((grant) => grant.keyword === keyword);
    return !grants.some((grant) => grant.borrowedByOppo)
        || grants.some((grant) => !grant.borrowedByOppo)
        || card.printedKeywords.some((instance) => instance.name === keyword && !instance.isBlank);
}

export default class OppoRancisisAncientCouncilor extends NonLeaderUnitCard {
    protected override getImplementationId() {
        return {
            id: '2370458497',
            internalName: 'oppo-rancisis#ancient-councilor'
        };
    }

    public override setupCardAbilities(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper) {
        this.addKeywordCopyAbility(registrar, AbilityHelper, KeywordName.Ambush);
        this.addKeywordCopyAbility(registrar, AbilityHelper, KeywordName.Grit);
        this.addKeywordCopyAbility(registrar, AbilityHelper, KeywordName.Hidden);
        this.addKeywordCopyAbility(registrar, AbilityHelper, KeywordName.Overwhelm);
        this.addKeywordCopyAbility(registrar, AbilityHelper, KeywordName.Saboteur);
        this.addKeywordCopyAbility(registrar, AbilityHelper, KeywordName.Sentinel);
        this.addKeywordCopyAbility(registrar, AbilityHelper, KeywordName.Shielded);

        registrar.addConstantAbility({
            title: `This unit gains ${TextHelper.Raid(2)} while a friendly unit has Raid`,
            condition: (context) => context.player.hasSomeArenaUnit({
                otherThan: context.source, keyword: KeywordName.Raid, condition: (unit) => independent(unit, KeywordName.Raid),
            }),
            ongoingEffect: AbilityHelper.ongoingEffects.gainKeyword(borrowed({ keyword: KeywordName.Raid, amount: 2 }))
        });

        registrar.addConstantAbility({
            title: `This unit gains ${TextHelper.Restore(2)} while a friendly unit has Restore`,
            condition: (context) => context.player.hasSomeArenaUnit({
                otherThan: context.source, keyword: KeywordName.Restore, condition: (unit) => independent(unit, KeywordName.Restore),
            }),
            ongoingEffect: AbilityHelper.ongoingEffects.gainKeyword(borrowed({ keyword: KeywordName.Restore, amount: 2 }))
        });
    }

    private addKeywordCopyAbility(registrar: INonLeaderUnitAbilityRegistrar, AbilityHelper: IAbilityHelper, keyword: NonParameterKeywordName) {
        registrar.addConstantAbility({
            title: `This unit gains ${KeywordHelpers.keywordDescription(keyword)} while a friendly unit has ${KeywordHelpers.keywordDescription(keyword)}`,
            condition: (context) => context.player.hasSomeArenaUnit({
                otherThan: context.source, keyword: keyword, condition: (unit) => independent(unit, keyword),
            }),
            ongoingEffect: AbilityHelper.ongoingEffects.gainKeyword(borrowed({ keyword: keyword }))
        });
    }
}
