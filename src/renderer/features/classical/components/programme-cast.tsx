import { Link } from 'react-router';

import styles from './programme-cast.module.css';

import { useCastLabels } from '/@/renderer/features/classical/hooks/use-cast-labels';
import { CastMember, groupCast } from '/@/renderer/features/classical/utils/programme';
import { artistPath } from '/@/renderer/features/shared/components/walnut/walnut-components';
import { typeset } from '/@/renderer/utils/typeset';

export const CastName = ({ member: { artistId, name } }: { member: CastMember }) =>
    artistId ? (
        <Link className={styles.link} to={artistPath(artistId)}>
            {typeset(name)}
        </Link>
    ) : (
        typeset(name)
    );

// Who plays, as it is at the front of a concert programme
export const ProgrammeCast = ({ cast }: { cast: CastMember[] }) => {
    const getLabel = useCastLabels();

    return (
        <dl className={styles.cast}>
            {groupCast(cast).map(({ labels, members }) => (
                <div className={styles.line} key={labels.join()}>
                    <dt>{getLabel(labels)}</dt>
                    <dd>
                        {members.map((member) => (
                            <span className={styles.name} key={member.artistId ?? member.name}>
                                <CastName member={member} />
                            </span>
                        ))}
                    </dd>
                </div>
            ))}
        </dl>
    );
};
